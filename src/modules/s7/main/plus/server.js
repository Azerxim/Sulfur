import net from 'net'
import { createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'crypto'
import { simulate } from '@azerxim/sulfur-sdk'
import {
  ACCESS_LEVEL,
  FUNCTION,
  IDS,
  LEGITIMATION_TYPE,
  OMS_EXPORTER_LABEL,
  OPCODE,
  OPERATING_STATE
} from './protocol/ids.js'
import { Reader, readValue, structElement } from './protocol/codec.js'
import {
  createObjectResponse,
  deleteObjectResponse,
  errorResponse,
  exploreResponse,
  getMultiVariablesResponse,
  getVarSubstreamedResponse,
  initSslResponse,
  readCreateObjectRequest,
  readDeleteObjectRequest,
  readExploreRequest,
  readGetMultiVariablesRequest,
  readGetVarSubstreamedRequest,
  readHeader,
  readSetMultiVariablesRequest,
  readSetVariableRequest,
  setMultiVariablesResponse,
  setVariableResponse
} from './protocol/messages.js'
import { COTP, Channel, connectConfirm, formatTsap } from './protocol/transport.js'
import { buildProgram, resolveAddress, typeInfoLists } from './program.js'
import { fromWire, toWire } from './values.js'
import { DEFAULT_IDENTITY, ITEM_ERRORS, PROTECTION_LEVELS } from '../../shared/plus/constants.js'
import { DATA_TYPES, isNumericType, parseArrayInput, parseInput } from '../../shared/plus/types.js'
import { t } from '../../shared/i18n'

const VALUES_EMIT_INTERVAL = 250
const MAX_LOG = 300
/** Identifiant de la structure « version de session » renvoyée à la création de la session. */
const SESSION_VERSION_STRUCT = 314
const FIRST_SESSION_ID = 0x380

/** Valeurs de retour des fonctions refusées : codes 16 bits négatifs, comme les CPU. */
const RETURN = {
  OK: 0n,
  ACCESS_DENIED: 0xd201n,
  LEGITIMATION_FAILED: 0xd202n,
  NOT_FOUND: 0xd203n,
  NOT_SUPPORTED: 0xd204n,
  INVALID: 0xd205n
}

const normalizeIp = (ip) => String(ip ?? '').replace(/^::ffff:/, '')
const sha1 = (data) => createHash('sha1').update(data).digest()
const sha256 = (data) => createHash('sha256').update(data).digest()

/**
 * Automate S7-1200 / 1500 simulé (S7CommPlus sur ISO-on-TCP, chiffré par TLS 1.3).
 *
 * Déroulement d'une connexion : COTP (TSAP « SIMATIC-ROOT-HMI » ou « -ES »), InitSsl en clair,
 * TLS, création de la session, puis lectures / écritures symboliques, exploration des blocs et
 * de leurs informations de type, authentification par mot de passe et RUN / STOP.
 *
 * Protection (niveau de la CPU sans mot de passe) : accès complet ; lecture (écriture refusée
 * aux connexions d'ingénierie) ; IHM (lecture et écriture réservées aux connexions IHM) ; aucun
 * accès. Le mot de passe donne l'accès complet. RUN / STOP exige l'accès complet.
 */
export class S7PlusServer {
  server = null
  config = null
  program = null
  sessions = new Map()
  logEntries = []
  cpuState = 'run'
  faults = []
  certificate = null
  simTimer = null
  emitTimer = null
  connectionSeq = 0
  sessionSeq = 0
  logSeq = 0
  valuesDirty = false

  /** `certificate()` : certificat TLS de l'automate { cert, key, info } (généré au premier démarrage). */
  constructor({ certificate, onStatus = () => {}, onValues = () => {}, onLog = () => {} } = {}) {
    this.getCertificate = certificate
    this.onStatus = onStatus
    this.onValues = onValues
    this.onLog = onLog
  }

  status() {
    return {
      running: !!this.server,
      endpoint: this.server ? `${this.config.host}:${this.config.port}` : null,
      config: this.config,
      cpuState: this.server ? this.cpuState : null,
      certificate: this.server ? this.certificate?.info : null,
      connections: [...this.sessions.values()].map((s) => ({
        id: s.id,
        remote: s.remote,
        since: s.since,
        tsap: s.tsap,
        tls: s.cipher,
        session: s.sessionId ? `0x${s.sessionId.toString(16)}` : null,
        access: s.sessionId ? this.accessLevel(s) : null,
        requests: s.requests
      }))
    }
  }

  logs() {
    return this.logEntries
  }

  clearLogs() {
    this.logEntries = []
    return []
  }

  log(level, message) {
    const entry = { id: ++this.logSeq, time: new Date().toISOString(), level, message }
    this.logEntries.push(entry)
    if (this.logEntries.length > MAX_LOG) this.logEntries.splice(0, this.logEntries.length - MAX_LOG)
    this.onLog(entry)
  }

  async start(options) {
    if (this.server) throw new Error(t('errors.alreadyStarted'))
    const config = {
      ...options,
      identity: { ...DEFAULT_IDENTITY, ...options?.identity },
      protection: { level: 'full', password: '', ...options?.protection },
      blocks: options?.blocks ?? [],
      variables: options?.variables ?? []
    }
    const port = Number(config.port)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(t('s7.plus.errors.invalidPort'))
    config.port = port
    if (!PROTECTION_LEVELS[config.protection.level]) config.protection.level = 'full'
    const program = buildProgram(config)
    const certificate = await this.getCertificate()

    const server = net.createServer((socket) => this.onConnection(socket))
    await new Promise((resolve, reject) => {
      server.once('error', (err) =>
        reject(new Error(err.code === 'EADDRINUSE' ? t('s7.plus.errors.portInUse', { port }) : err.message))
      )
      server.listen(port, config.host || '0.0.0.0', resolve)
    })
    server.on('error', (err) => this.log('error', err.message))

    this.server = server
    this.config = config
    this.program = program
    this.certificate = certificate
    this.cpuState = 'run'
    this.t0 = Date.now()
    this.startSimulation()
    this.emitTimer = setInterval(() => {
      if (!this.valuesDirty) return
      this.valuesDirty = false
      this.onValues(this.values())
    }, VALUES_EMIT_INTERVAL)
    this.log('info', t('s7.plus.log.started', { endpoint: `${config.host}:${port}` }))
    this.onStatus(this.status())
    return this.status()
  }

  async stop() {
    if (!this.server) return this.status()
    clearInterval(this.simTimer)
    clearInterval(this.emitTimer)
    for (const s of this.sessions.values()) s.channel.destroy()
    this.sessions.clear()
    const server = this.server
    this.server = null
    await new Promise((resolve) => server.close(() => resolve()))
    this.log('info', t('s7.plus.log.stopped'))
    this.onStatus(this.status())
    return this.status()
  }

  requireRunning() {
    if (!this.server) throw new Error(t('errors.notStarted'))
  }

  // --- Connexions --------------------------------------------------------------------------

  onConnection(socket) {
    const ip = normalizeIp(socket.remoteAddress)
    if (this.fault('cut')) {
      this.log('warn', t('s7.plus.log.faultCut', { ip }))
      socket.destroy()
      return
    }
    socket.setNoDelay(true)
    const channel = new Channel(socket)
    const session = {
      id: ++this.connectionSeq,
      channel,
      remote: `${ip}:${socket.remotePort}`,
      since: new Date().toISOString(),
      tsap: null,
      hmi: true,
      cipher: null,
      sessionId: 0,
      ready: false,
      legitimated: false,
      challenge: null,
      omsKey: null,
      requests: 0
    }
    this.sessions.set(session.id, session)
    channel.on('cotp', (cotp) => this.onCotp(session, cotp))
    channel.on('message', (message) => this.onMessage(session, message))
    channel.on('secure', () => {
      const cipher = channel.tls.getCipher()
      session.cipher = `${channel.tls.getProtocol()} ${cipher?.name ?? ''}`.trim()
      this.log('info', t('s7.plus.log.tls', { remote: session.remote, cipher: session.cipher }))
      this.onStatus(this.status())
    })
    channel.on('error', (err) => {
      if (this.sessions.has(session.id))
        this.log('warn', t('s7.plus.log.invalidFrame', { remote: session.remote, message: err.message }))
    })
    channel.on('close', () => {
      if (!this.sessions.delete(session.id)) return
      this.log('info', t('s7.plus.log.disconnected', { remote: session.remote }))
      this.onStatus(this.status())
    })
    this.log('info', t('s7.plus.log.connected', { remote: session.remote }))
    this.onStatus(this.status())
  }

  onCotp(session, cotp) {
    if (cotp.type === COTP.CR) {
      session.tsap = formatTsap(cotp.params[0xc2])
      // Connexion d'ingénierie (« SIMATIC-ROOT-ES ») ; IHM pour tout autre TSAP.
      session.hmi = !/-ES$/i.test(session.tsap)
      session.channel.writeRaw(connectConfirm(cotp))
      this.onStatus(this.status())
    } else if (cotp.type === COTP.DR) {
      session.channel.destroy()
    }
  }

  /** Envoie une réponse, avec les défauts injectés (délai, absence de réponse). */
  reply(session, version, writer) {
    if (this.fault('noResponse')) return
    const send = () => !session.channel.socket.destroyed && session.channel.send(version, writer.buffer())
    const delay = Number(this.fault('delay')?.params?.ms) || 0
    if (delay > 0) setTimeout(send, delay)
    else send()
  }

  onMessage(session, { version, data, event }) {
    if (event) return
    let req
    try {
      req = readHeader(data)
    } catch (err) {
      this.log('warn', t('s7.plus.log.invalidFrame', { remote: session.remote, message: err.message }))
      return session.channel.destroy()
    }
    if (req.opcode !== OPCODE.REQUEST) return
    session.requests++
    const respond = (writer) => this.reply(session, version, writer)
    const r = req.reader
    try {
      if (req.fn === FUNCTION.INIT_SSL) return this.initSsl(session, req, version)
      if (!session.channel.secure) {
        this.log('warn', t('s7.plus.log.tlsRequired', { remote: session.remote }))
        return session.channel.destroy()
      }
      if (req.fn === FUNCTION.CREATE_OBJECT) return respond(this.createSession(session, req, r))
      if (!session.sessionId || req.sessionId !== session.sessionId) {
        respond(errorResponse({ fn: req.fn, seq: req.seq, returnValue: RETURN.INVALID }))
        return
      }
      switch (req.fn) {
        case FUNCTION.SET_MULTI_VARIABLES:
          return respond(this.setMultiVariables(session, req, readSetMultiVariablesRequest(r)))
        case FUNCTION.GET_MULTI_VARIABLES:
          return respond(this.getMultiVariables(session, req, readGetMultiVariablesRequest(r)))
        case FUNCTION.EXPLORE:
          return respond(this.explore(session, req, readExploreRequest(r)))
        case FUNCTION.GET_VAR_SUBSTREAMED:
          return respond(this.getAttribute(session, req, readGetVarSubstreamedRequest(r)))
        case FUNCTION.SET_VARIABLE:
          return respond(this.setAttribute(session, req, readSetVariableRequest(r)))
        case FUNCTION.DELETE_OBJECT:
          return this.deleteObject(session, req, readDeleteObjectRequest(r), respond)
        default:
          return respond(errorResponse({ fn: req.fn, seq: req.seq, returnValue: RETURN.NOT_SUPPORTED }))
      }
    } catch (err) {
      this.log('warn', t('s7.plus.log.invalidFrame', { remote: session.remote, message: err.message }))
      respond(errorResponse({ fn: req.fn, seq: req.seq, returnValue: RETURN.INVALID }))
    }
  }

  /** Identifiant d'intégrité de la réponse : séquence + identifiant de la requête. */
  integrity = (req, iid) => (iid === undefined ? undefined : (req.seq + iid) >>> 0)

  initSsl(session, req, version) {
    if (session.channel.tls) return session.channel.destroy()
    // Réponse en clair, puis la négociation TLS du client arrive dans les données COTP suivantes.
    session.channel.send(version, initSslResponse({ seq: req.seq }).buffer())
    session.channel.startTlsServer(this.certificate)
  }

  createSession(session, req, r) {
    const { requestId } = readCreateObjectRequest(r)
    if (requestId !== IDS.ObjectServerSessionContainer || session.sessionId)
      return errorResponse({ fn: req.fn, seq: req.seq, returnValue: RETURN.NOT_SUPPORTED })
    session.sessionId = FIRST_SESSION_ID + 2 * this.sessionSeq++
    const { orderCode, firmware } = this.config.identity
    const version = {
      type: 'Struct',
      id: SESSION_VERSION_STRUCT,
      elements: [[IDS.SessionVersionSystemPAOMString, { type: 'WString', value: `1;${orderCode};${firmware}` }]]
    }
    this.log('info', t('s7.plus.log.session', { remote: session.remote, id: `0x${session.sessionId.toString(16)}` }))
    this.onStatus(this.status())
    return createObjectResponse({
      seq: req.seq,
      ids: [session.sessionId, session.sessionId + 1],
      object: {
        rid: session.sessionId,
        classId: IDS.ClassServerSession,
        attributes: new Map([[IDS.ServerSessionVersion, version]]),
        objects: []
      }
    })
  }

  deleteObject(session, req, { objectId, iid }, respond) {
    if (objectId !== session.sessionId) {
      respond(
        deleteObjectResponse({ seq: req.seq, returnValue: RETURN.NOT_FOUND, objectId, iid: this.integrity(req, iid) })
      )
      return
    }
    // Suppression de sa propre session : pas d'identifiant d'intégrité, puis fin de la connexion.
    respond(deleteObjectResponse({ seq: req.seq, objectId }))
    session.sessionId = 0
    setTimeout(() => session.channel.destroy(), 50)
  }

  // --- Protection ---------------------------------------------------------------------------

  accessLevel(session) {
    return session.legitimated ? ACCESS_LEVEL.FULL : PROTECTION_LEVELS[this.config.protection.level]
  }

  canRead(session) {
    const level = this.accessLevel(session)
    return level <= ACCESS_LEVEL.READ || (session.hmi && level <= ACCESS_LEVEL.HMI)
  }

  canWrite(session) {
    const level = this.accessLevel(session)
    return level === ACCESS_LEVEL.FULL || (session.hmi && level <= ACCESS_LEVEL.HMI)
  }

  getAttribute(session, req, { inObjectId, attributeId, iid }) {
    const answer = (value, returnValue = RETURN.OK) =>
      getVarSubstreamedResponse({ seq: req.seq, returnValue, value, iid: this.integrity(req, iid) })
    if (inObjectId === session.sessionId && attributeId === IDS.EffectiveProtectionLevel)
      return answer({ type: 'UDInt', value: this.accessLevel(session) })
    if (inObjectId === session.sessionId && attributeId === IDS.ServerSessionRequest) {
      session.challenge = randomBytes(20)
      return answer({ type: 'USInt', array: true, value: [...session.challenge] })
    }
    if (inObjectId === IDS.TheCPUexecUnit && attributeId === IDS.CPUexecUnitOperatingStateReq)
      return answer({ type: 'DInt', value: this.cpuState === 'run' ? OPERATING_STATE.RUN : OPERATING_STATE.STOP })
    return answer(null, RETURN.NOT_FOUND)
  }

  setAttribute(session, req, { inObjectId, attributeId, value, iid }) {
    const answer = (returnValue = RETURN.OK) =>
      setVariableResponse({ seq: req.seq, returnValue, iid: this.integrity(req, iid) })
    if (inObjectId === session.sessionId && attributeId === IDS.ServerSessionResponse)
      return answer(this.legitimateLegacy(session, value))
    if (inObjectId === session.sessionId && attributeId === IDS.Legitimate)
      return answer(this.legitimateNew(session, value))
    if (inObjectId === IDS.TheCPUexecUnit && attributeId === IDS.CPUexecUnitOperatingStateReq) {
      if (this.accessLevel(session) !== ACCESS_LEVEL.FULL) {
        this.log('warn', t('s7.plus.log.controlRefused', { remote: session.remote }))
        return answer(RETURN.ACCESS_DENIED)
      }
      const state = value?.value === OPERATING_STATE.STOP ? 'stop' : value?.value === OPERATING_STATE.RUN ? 'run' : null
      if (!state) return answer(RETURN.INVALID)
      this.setCpuState(state, session.remote)
      return answer()
    }
    return answer(RETURN.NOT_FOUND)
  }

  /** Ancienne méthode : SHA-1 du mot de passe XOR le défi. */
  legitimateLegacy(session, value) {
    const challenge = session.challenge
    session.challenge = null
    const password = this.config.protection.password
    const response = Buffer.from(value?.value ?? [])
    const ok =
      !!password &&
      challenge?.length === response.length &&
      timingSafeEqual(Buffer.from(sha1(Buffer.from(password, 'utf8')).map((b, i) => b ^ challenge[i])), response)
    return this.legitimated(session, ok)
  }

  /**
   * Nouvelle méthode : charge utile chiffrée en AES-256-CBC, clé = SHA-256 de la clé dérivée de
   * la session TLS (renouvelée à chaque tentative), vecteur = 16 premiers octets du défi.
   */
  legitimateNew(session, value) {
    const challenge = session.challenge
    session.challenge = null
    const password = this.config.protection.password
    let ok
    try {
      session.omsKey = sha256(session.omsKey ?? session.channel.exportKeyingMaterial(32, OMS_EXPORTER_LABEL))
      const decipher = createDecipheriv('aes-256-cbc', session.omsKey, challenge.subarray(0, 16))
      const plain = Buffer.concat([decipher.update(Buffer.from(value.value)), decipher.final()])
      const payload = readValue(new Reader(plain))
      const type = structElement(payload, IDS.LegitimationPayloadType)?.value
      const secret = Buffer.from(structElement(payload, IDS.LegitimationPayloadPassword)?.value ?? [])
      const expected =
        type === LEGITIMATION_TYPE.LEGACY ? sha1(Buffer.from(password, 'utf8')) : Buffer.from(password, 'utf8')
      ok = !!password && secret.length === expected.length && timingSafeEqual(secret, expected)
    } catch {
      ok = false
    }
    return this.legitimated(session, ok)
  }

  legitimated(session, ok) {
    if (ok) session.legitimated = true
    this.log(
      ok ? 'info' : 'warn',
      t(`s7.plus.log.${ok ? 'legitimated' : 'legitimationFailed'}`, { remote: session.remote })
    )
    this.onStatus(this.status())
    return ok ? RETURN.OK : RETURN.LEGITIMATION_FAILED
  }

  // --- Variables -----------------------------------------------------------------------------

  /** Code d'erreur forcé par un défaut actif (lecture ou écriture). */
  forcedCode(write) {
    const fault = this.faults.find(
      (f) =>
        f.type === 'exception' &&
        (!f.params?.scope || f.params.scope === 'all' || (f.params.scope === 'write') === write)
    )
    return fault ? Number(fault.params?.code) || ITEM_ERRORS.HARDWARE_FAULT : null
  }

  getMultiVariables(session, req, { addresses, iid }) {
    const forced = this.forcedCode(false)
    const allowed = this.canRead(session)
    const results = addresses.map((address) => {
      if (forced) return { error: BigInt(forced) }
      if (!allowed) return { error: BigInt(ITEM_ERRORS.ACCESS_DENIED) }
      const target = resolveAddress(this.program, address, ITEM_ERRORS)
      if (target.error) return { error: BigInt(target.error) }
      if (target.typeInfoRid) return { value: { type: 'RID', value: target.typeInfoRid } }
      const { node, index } = target
      if (index !== undefined) return { value: toWire(node.dataType, node.value[index]) }
      return { value: toWire(node.dataType, node.value, { count: node.count, length: node.length }) }
    })
    return getMultiVariablesResponse({ seq: req.seq, results, iid: this.integrity(req, iid) })
  }

  setMultiVariables(session, req, { inObjectId, attributeIds, addresses, values, iid }) {
    const response = (errors) => setMultiVariablesResponse({ seq: req.seq, errors, iid: this.integrity(req, iid) })
    if (inObjectId) {
      // Fin de l'établissement de la session : le client renvoie la version de session.
      if (inObjectId === session.sessionId && attributeIds.includes(IDS.ServerSessionVersion)) {
        session.ready = true
        return response([])
      }
      return response(attributeIds.map((_, i) => ({ item: i + 1, error: BigInt(ITEM_ERRORS.NOT_FOUND) })))
    }
    const forced = this.forcedCode(true)
    const allowed = this.canWrite(session) && !this.config.readOnly
    const errors = []
    addresses.forEach((address, i) => {
      const fail = (code) => errors.push({ item: i + 1, error: BigInt(code) })
      if (forced) return fail(forced)
      if (!allowed) return fail(ITEM_ERRORS.ACCESS_DENIED)
      const target = resolveAddress(this.program, address, ITEM_ERRORS)
      if (target.error) return fail(target.error)
      if (target.typeInfoRid) return fail(ITEM_ERRORS.READ_ONLY)
      const { node, index } = target
      if (node.readOnly) return fail(ITEM_ERRORS.READ_ONLY)
      let value
      try {
        value =
          index !== undefined
            ? fromWire(node.dataType, values[i])
            : fromWire(node.dataType, values[i], { count: node.count })
      } catch {
        return fail(ITEM_ERRORS.TYPE_MISMATCH)
      }
      if (node.length !== undefined && [...value].length > node.length) return fail(ITEM_ERRORS.OUT_OF_RANGE)
      // Valeur réécrite en entier (et non modifiée en place) : la variable peut être celle d'un point S7.
      if (index !== undefined) node.value = node.value.map((v, k) => (k === index ? value : v))
      else node.value = node.count ? [...value, ...node.value.slice(value.length)].slice(0, node.count) : value
      this.valuesDirty = true
      this.log('info', t('s7.plus.log.write', { remote: session.remote, symbol: this.symbolOf(node, index) }))
    })
    if (errors.length && !forced)
      this.log('warn', t('s7.plus.log.writeRefused', { remote: session.remote, count: errors.length }))
    return response(errors)
  }

  /** Symbole d'une variable du programme simulé (journal). */
  symbolOf(node, index) {
    const owner = node.owner
    const root = owner.number ? `"${owner.name}".` : ''
    return `${root}${node.def.name}${index !== undefined ? `[${index}]` : ''}`
  }

  // --- Exploration ----------------------------------------------------------------------------

  explore(session, req, { exploreId, filter, attributes, iid }) {
    const answer = (objects, returnValue = RETURN.OK) =>
      exploreResponse({ seq: req.seq, returnValue, exploreId, iid: this.integrity(req, iid), objects })
    if (!this.canRead(session)) return answer([], RETURN.ACCESS_DENIED)
    const want = (id) => !attributes.length || attributes.includes(id)
    const dbObject = (b) => {
      const attrs = new Map()
      if (want(IDS.ObjectVariableTypeName)) attrs.set(IDS.ObjectVariableTypeName, { type: 'WString', value: b.name })
      if (want(IDS.BlockNumber)) attrs.set(IDS.BlockNumber, { type: 'UInt', value: b.number })
      return { rid: b.rid, classId: IDS.DBClass, attributes: attrs, objects: [] }
    }
    const typeInfoObject = (tiRid) => {
      const { name, node } = this.program.typeInfos.get(tiRid)
      return {
        rid: tiRid,
        classId: IDS.ClassTypeInfo,
        attributes: new Map([[IDS.ObjectVariableTypeName, { type: 'WString', value: name }]]),
        objects: [],
        ...typeInfoLists(node)
      }
    }
    const dbs = [...this.program.blocks.values()].sort((a, b) => a.number - b.number)
    if (exploreId === IDS.ThePLCProgram) {
      // Filtre « instance de la classe DB » : liste des DB seuls.
      if (filter) return answer(dbs.map(dbObject))
      return answer([
        { rid: IDS.ThePLCProgram, classId: IDS.PLCProgramClass, attributes: new Map(), objects: dbs.map(dbObject) }
      ])
    }
    if (exploreId === IDS.ObjectOMSTypeInfoContainer) {
      return answer([
        {
          rid: IDS.ObjectOMSTypeInfoContainer,
          classId: IDS.ClassOMSTypeInfoContainer,
          attributes: new Map(),
          objects: [...this.program.typeInfos.keys()].map(typeInfoObject)
        }
      ])
    }
    if (this.program.typeInfos.has(exploreId)) return answer([typeInfoObject(exploreId)])
    return answer([], RETURN.NOT_FOUND)
  }

  // --- Valeurs, état de la CPU --------------------------------------------------------------

  values() {
    if (!this.program) return {}
    return Object.fromEntries([...this.program.variables].map(([id, node]) => [id, node.value]))
  }

  setValue(id, raw) {
    this.requireRunning()
    const node = this.program.variables.get(id)
    if (!node) throw new Error(t('s7.plus.errors.unknownVariable'))
    node.value = node.count
      ? parseArrayInput(node.dataType, raw, node.count)
      : parseInput(node.dataType, raw, { length: node.length })
    this.valuesDirty = true
    this.onValues(this.values())
    return node.value
  }

  setCpuState(state, by) {
    this.requireRunning()
    if (!['run', 'stop'].includes(state)) throw new Error(t('s7.plus.errors.invalidCpuState'))
    if (state !== this.cpuState) {
      this.cpuState = state
      if (state === 'run') this.t0 = Date.now()
      this.log('info', by ? t(`s7.plus.log.cpu.${state}By`, { remote: by }) : t(`s7.plus.log.cpu.${state}`))
      this.onStatus(this.status())
    }
    return this.status()
  }

  setUpdateRate(rate) {
    this.requireRunning()
    const n = Number(rate)
    if (!Number.isFinite(n) || n < 10) throw new Error(t('errors.minPeriod', { min: 10 }))
    this.config = { ...this.config, updateRate: n }
    this.startSimulation()
    this.onStatus(this.status())
    return this.status()
  }

  setReadOnly(readOnly) {
    this.requireRunning()
    this.config = { ...this.config, readOnly: !!readOnly }
    this.onStatus(this.status())
    return this.status()
  }

  /** Niveau de protection et mot de passe, modifiables pendant que l'automate tourne. */
  setProtection(protection) {
    this.requireRunning()
    const next = { ...this.config.protection, ...protection }
    if (!PROTECTION_LEVELS[next.level]) throw new Error(t('s7.plus.errors.invalidProtection'))
    this.config = { ...this.config, protection: next }
    this.onStatus(this.status())
    return this.status()
  }

  // --- Défauts injectés et simulation ---------------------------------------------------------

  fault(type, id) {
    return this.faults.find((f) => f.type === type && (id === undefined || !f.points?.length || f.points.includes(id)))
  }

  setFaults(faults = []) {
    const wasCut = !!this.fault('cut')
    this.faults = faults
    if (this.server && !wasCut && this.fault('cut')) {
      for (const s of this.sessions.values()) s.channel.destroy()
      this.log('warn', t('s7.plus.log.faultCutAll'))
    }
  }

  startSimulation() {
    clearInterval(this.simTimer)
    const dt = Number(this.config.updateRate) || 100
    this.simTimer = setInterval(() => {
      if (this.cpuState !== 'run') return
      const elapsed = Date.now() - this.t0
      for (const node of this.program.variables.values()) {
        const { def, dataType } = node
        if (!def.simulation || def.simulation === 'none' || node.count || !isNumericType(dataType)) continue
        if (this.fault('freeze', def.id)) continue
        const variable = { ...def, min: Number(def.min), max: Number(def.max), period: Number(def.period) || 1000 }
        const kind = DATA_TYPES[dataType].kind
        let v = simulate(
          { ...variable, dataType: kind === 'bool' ? 'Boolean' : kind === 'int' ? 'Int32' : 'Double' },
          typeof node.value === 'string' ? Number(node.value) : node.value,
          elapsed,
          dt
        )
        if (kind === 'bool' && typeof v !== 'boolean') v = v >= (variable.min + variable.max) / 2
        try {
          node.value = kind === 'bool' ? v : parseInput(dataType, kind === 'int' ? Math.round(v) : v)
        } catch {
          continue
        }
        this.valuesDirty = true
      }
    }, dt)
  }
}
