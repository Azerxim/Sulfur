import net from 'net'
import { createCipheriv, createHash, randomUUID } from 'crypto'
import {
  ACCESS_LEVEL,
  CONTROLLER_AREAS,
  FUNCTION,
  IDS,
  LEGITIMATION_TYPE,
  LID_TYPE_INFO,
  OFFSET_INFO,
  OMS_EXPORTER_LABEL,
  OPCODE,
  OPERATING_STATE,
  PROTOCOL,
  SET_FUNCTIONS,
  SOFT_DATATYPE,
  TAG_ATTRIBUTE,
  isDbArea
} from './protocol/ids.js'
import { Writer, writeValue } from './protocol/codec.js'
import { offsetInfoType, walkObjects } from './protocol/objects.js'
import {
  createSessionRequest,
  deleteObjectRequest,
  exploreRequest,
  getMultiVariablesRequest,
  getVarSubstreamedRequest,
  initSslRequest,
  readCreateObjectResponse,
  readExploreResponse,
  readGetMultiVariablesResponse,
  readGetVarSubstreamedResponse,
  readHeader,
  readSetMultiVariablesResponse,
  returnCode,
  setMultiVariablesRequest,
  setVariableRequest
} from './protocol/messages.js'
import { COTP, Channel, LOCAL_TSAP, REMOTE_TSAPS, connectRequest } from './protocol/transport.js'
import { fromWire, plainValue, softTypeName, toWire, typeOfSoftType } from './values.js'
import { CONTROLLER_AREA_KEYS, DEFAULT_CLIENT_CONFIG, ITEM_ERRORS } from '../../shared/plus/constants.js'
import { formatAccessString, formatSymbol, parseAccessString, parseSymbol } from '../../shared/plus/symbols.js'
import { parseArrayInput, parseInput } from '../../shared/plus/types.js'
import { t } from '../../shared/i18n'

/** Nombre maximal de variables par requête de lecture ou d'écriture. */
export const MAX_ITEMS = 20
const ITEM_ERROR_NAMES = Object.fromEntries(Object.entries(ITEM_ERRORS).map(([name, code]) => [code, name]))

const hex = (n, width = 0) => `0x${BigInt(n).toString(16).toUpperCase().padStart(width, '0')}`
const sha1 = (data) => createHash('sha1').update(data).digest()
const sha256 = (data) => createHash('sha256').update(data).digest()

/** Message traduit d'un code d'erreur d'élément (codes de l'automate simulé, hexadécimal sinon). */
export function describeItemError(code) {
  const name = ITEM_ERROR_NAMES[Number(code)]
  return t('s7.plus.itemErrors.format', {
    code: hex(code),
    message: name ? t(`s7.plus.itemErrors.${name}`) : t('s7.plus.itemErrors.unknown')
  })
}

/** Référence et firmware de la chaîne de version de session (« 1;6ES7 516-3AN02-0AB0;V3.1 »). */
export function parseIdentity(paom) {
  const parts = String(paom ?? '').split(';')
  return { orderCode: parts[1]?.trim() || null, firmware: parts[2]?.trim() || null, raw: paom ?? null }
}

/**
 * Méthode d'authentification selon la CPU (S7-1500 ≥ V3.1, S7-1200 ≥ V4.7, nouvelles S7-1200 G2 :
 * nouvelle méthode ; versions antérieures : ancienne). Retourne 'legacy' ou 'new'.
 */
export function legitimationMethod(paom) {
  const m = /^[^;]*;[^;]*[17]\s?(\d{3}).*;[VS](\d{1,2})\.(\d+)$/i.exec(String(paom ?? '').trim())
  if (!m) return 'new'
  const [device, major, minor] = [m[1], Number(m[2]), Number(m[3])]
  const version = major * 100 + minor
  if (device.startsWith('5')) return version < 301 ? 'legacy' : 'new'
  if (device.startsWith('2')) return /50-0XB0/i.test(paom) || version >= 407 ? 'new' : 'legacy'
  if (device.startsWith('6')) return 'legacy'
  return 'new'
}

/**
 * Client S7CommPlus des S7-1200 (firmware ≥ V4.5) et S7-1500 (≥ V2.9), ou de l'automate simulé de
 * ce module : communication chiffrée (TLS 1.3), accès symbolique aux blocs optimisés sans activer
 * PUT/GET, exploration des variables, authentification par mot de passe, RUN / STOP.
 */
export class S7PlusClient {
  channel = null
  config = null
  seq = 0
  integrityId = 0
  integritySetId = 0
  sessionId = 0
  ready = false
  pending = new Map()
  /** Requêtes envoyées l'une après l'autre (une seule requête en cours, comme les IHM). */
  queue = Promise.resolve()
  omsKey = null
  identity = null
  tlsInfo = null
  accessLevel = null
  legitimated = false
  cpuState = null
  /** Blocs de données et informations de type explorés (cache de la connexion). */
  blocks = null
  typeInfos = new Map()
  resolved = new Map()
  watches = new Map()
  /** Dernière lecture par surveillance : id -> { value, error, time } */
  last = new Map()
  pollTimer = null
  polling = false

  /** `onWatches(watches)` : liste des surveillances modifiée (enregistrée par le module). */
  constructor({ onStatus = () => {}, onData = () => {}, onWatches = () => {} } = {}) {
    this.onStatus = onStatus
    this.onData = onData
    this.onWatches = onWatches
  }

  get connected() {
    return !!this.channel && this.ready
  }

  status() {
    const connected = this.connected
    return {
      connected,
      endpoint: connected ? `${this.config.host}:${this.config.port}` : null,
      connection: connected ? this.config.connection : null,
      session: connected ? hex(this.sessionId) : null,
      identity: connected ? this.identity : null,
      tls: connected ? this.tlsInfo : null,
      accessLevel: connected ? this.accessLevel : null,
      legitimated: connected && this.legitimated,
      cpuState: connected ? this.cpuState : null,
      pollInterval: this.config?.pollInterval ?? DEFAULT_CLIENT_CONFIG.pollInterval,
      watches: [...this.watches.values()]
    }
  }

  static normalize(options) {
    const config = { ...DEFAULT_CLIENT_CONFIG, ...options }
    const port = Number(config.port)
    if (!config.host?.trim()) throw new Error(t('s7.plus.errors.missingHost'))
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(t('s7.plus.errors.invalidPort'))
    config.host = config.host.trim()
    config.port = port
    config.timeout = Math.max(500, Number(config.timeout) || 5000)
    config.pollInterval = Math.max(50, Number(config.pollInterval) || 500)
    config.connection = REMOTE_TSAPS[config.connection] ? config.connection : 'HMI'
    config.thumbprint = String(config.thumbprint ?? '')
      .replace(/[^0-9a-f]/gi, '')
      .toLowerCase()
    if (config.thumbprint && config.thumbprint.length !== 64) throw new Error(t('s7.plus.errors.invalidThumbprint'))
    return config
  }

  // --- Connexion -----------------------------------------------------------------------------

  async connect(options) {
    if (this.channel) await this.disconnect()
    const config = S7PlusClient.normalize(options)
    const socket = await this.open(config)
    const channel = new Channel(socket)
    this.config = config
    this.channel = channel
    this.seq = 0
    this.integrityId = 0
    this.integritySetId = 0
    this.sessionId = 0
    this.ready = false
    this.omsKey = null
    this.blocks = null
    this.typeInfos.clear()
    this.resolved.clear()
    this.legitimated = false
    channel.on('message', (message) => this.onMessage(channel, message))
    channel.on('error', () => {})
    channel.on('close', () => {
      if (this.channel !== channel) return
      const wasReady = this.ready
      this.cleanup(new Error(t('s7.plus.errors.closed')))
      if (wasReady) this.onStatus({ ...this.status(), lost: true })
    })

    try {
      // Connexion ISO : le TSAP distant désigne la connexion IHM ou d'ingénierie de la CPU.
      const cc = await this.waitCotp(channel, config.timeout)
      if (cc.type !== COTP.CC)
        throw new Error(t('s7.plus.errors.isoRefused', { tsap: REMOTE_TSAPS[config.connection] }))

      // InitSsl en clair, puis TLS sur les données COTP.
      await this.call(FUNCTION.INIT_SSL, PROTOCOL.V1, ({ seq }) => initSslRequest({ seq }), { integrity: false })
      let tlsSocket
      try {
        tlsSocket = await channel.startTlsClient({ timeout: config.timeout })
      } catch (err) {
        throw new Error(t('s7.plus.errors.tls', { message: err.message }), { cause: err })
      }
      this.tlsInfo = describeTls(tlsSocket)
      if (config.thumbprint && config.thumbprint !== this.tlsInfo.thumbprint)
        throw new Error(t('s7.plus.errors.thumbprintMismatch', { thumbprint: this.tlsInfo.thumbprint }))

      // Session : création, puis renvoi de sa version pour l'activer.
      const created = await this.call(FUNCTION.CREATE_OBJECT, PROTOCOL.V1, ({ seq }) => createSessionRequest({ seq }), {
        integrity: false
      })
      this.check(created)
      const { ids, object } = readCreateObjectResponse(created.reader)
      const version = object?.attributes.get(IDS.ServerSessionVersion)
      if (!ids.length || !version) throw new Error(t('s7.plus.errors.session'))
      this.sessionId = ids[0]
      const setup = await this.call(
        FUNCTION.SET_MULTI_VARIABLES,
        PROTOCOL.V2,
        ({ seq }) =>
          setMultiVariablesRequest({
            seq,
            sessionId: this.sessionId,
            inObjectId: this.sessionId,
            attributeIds: [IDS.ServerSessionVersion],
            values: [version]
          }),
        { integrity: false }
      )
      this.check(setup)
      this.ready = true
      const paom = version.elements?.find(([id]) => id === IDS.SessionVersionSystemPAOMString)?.[1]?.value
      this.identity = parseIdentity(paom)

      // Protection : authentification si un mot de passe est donné et que l'accès n'est pas complet.
      this.accessLevel = await this.readProtectionLevel()
      if (config.password && this.accessLevel > ACCESS_LEVEL.FULL) {
        await this.legitimate(config.password, config.username)
        this.accessLevel = await this.readProtectionLevel()
      }
    } catch (err) {
      this.cleanup(err)
      channel.destroy()
      throw err
    }

    // État de la CPU : facultatif (attribut lu par l'automate simulé, pas toujours par les CPU).
    await this.readCpuState().catch(() => null)
    this.startPolling()
    this.onStatus(this.status())
    return this.status()
  }

  open(config) {
    return new Promise((resolve, reject) => {
      const socket = net.connect({ host: config.host, port: config.port })
      const timer = setTimeout(
        () => socket.destroy(new Error(t('s7.plus.errors.connectTimeout', { timeout: config.timeout }))),
        config.timeout
      )
      const onError = (err) => {
        clearTimeout(timer)
        reject(
          new Error(
            err.code === 'ECONNREFUSED'
              ? t('s7.plus.errors.connectionRefused', { host: config.host, port: config.port })
              : err.message
          )
        )
      }
      socket.once('connect', () => {
        clearTimeout(timer)
        socket.setNoDelay(true)
        socket.off('error', onError)
        resolve(socket)
      })
      socket.once('error', onError)
    })
  }

  waitCotp(channel, timeout) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup()
        reject(new Error(t('s7.plus.errors.responseTimeout', { timeout })))
      }, timeout)
      const onCotp = (cotp) => {
        cleanup()
        resolve(cotp)
      }
      const onClose = () => {
        cleanup()
        reject(new Error(t('s7.plus.errors.closedDuringHandshake')))
      }
      const cleanup = () => {
        clearTimeout(timer)
        channel.off('cotp', onCotp)
        channel.off('close', onClose)
      }
      channel.on('cotp', onCotp)
      channel.on('close', onClose)
      channel.writeRaw(connectRequest(LOCAL_TSAP, REMOTE_TSAPS[this.config.connection]))
    })
  }

  async disconnect() {
    const channel = this.channel
    if (channel && this.ready) {
      // Suppression de la session (la réponse ne porte pas d'identifiant d'intégrité).
      await Promise.race([
        this.call(FUNCTION.DELETE_OBJECT, PROTOCOL.V2, (h) =>
          deleteObjectRequest({ ...h, objectId: this.sessionId })
        ).catch(() => null),
        new Promise((resolve) => setTimeout(resolve, 500))
      ])
    }
    this.cleanup(new Error(t('s7.plus.errors.disconnected')))
    channel?.destroy()
    this.onStatus(this.status())
    return this.status()
  }

  cleanup(error) {
    clearInterval(this.pollTimer)
    this.pollTimer = null
    this.channel = null
    this.ready = false
    this.last.clear()
    for (const p of this.pending.values()) {
      clearTimeout(p.timer)
      p.reject(error)
    }
    this.pending.clear()
  }

  onMessage(channel, { data, event }) {
    if (event || channel !== this.channel) return
    let res
    try {
      res = readHeader(data)
    } catch {
      return
    }
    if (res.opcode !== OPCODE.RESPONSE && res.opcode !== OPCODE.RESPONSE2) return
    const pending = this.pending.get(res.seq)
    if (!pending) return
    this.pending.delete(res.seq)
    clearTimeout(pending.timer)
    if (res.fn !== pending.fn) pending.reject(new Error(t('s7.plus.errors.unexpectedResponse')))
    else pending.resolve(res)
  }

  nextIntegrity(fn) {
    if (SET_FUNCTIONS.has(fn)) return (this.integritySetId = (this.integritySetId + 1) >>> 0)
    return (this.integrityId = (this.integrityId + 1) >>> 0)
  }

  /**
   * Envoie une requête et attend la réponse de même numéro de séquence (requêtes sérialisées).
   * `build({ seq, sessionId, iid })` retourne le Writer du message.
   */
  call(fn, version, build, { integrity = true } = {}) {
    const run = () => {
      if (!this.channel) return Promise.reject(new Error(t('errors.notConnected')))
      this.seq = this.seq >= 0xffff ? 1 : this.seq + 1
      const seq = this.seq
      const iid = integrity && this.ready ? this.nextIntegrity(fn) : undefined
      const writer = build({ seq, sessionId: this.sessionId || IDS.ObjectNullServerSession, iid })
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(seq)
          reject(new Error(t('s7.plus.errors.responseTimeout', { timeout: this.config.timeout })))
        }, this.config.timeout)
        this.pending.set(seq, { resolve, reject, timer, fn })
        this.channel.send(version, writer.buffer())
      })
    }
    const result = this.queue.then(run, run)
    this.queue = result.catch(() => {})
    return result
  }

  /** Lève une erreur traduite si la valeur de retour d'une fonction signale un refus. */
  check(res) {
    if (returnCode(res.returnValue) < 0)
      throw new Error(t('s7.plus.errors.function', { code: hex(BigInt.asUintN(16, BigInt(res.returnValue)), 4) }))
    return res
  }

  // --- Attributs, protection, état de la CPU --------------------------------------------------

  async getAttribute(inObjectId, attributeId) {
    const res = await this.call(FUNCTION.GET_VAR_SUBSTREAMED, PROTOCOL.V2, (h) =>
      getVarSubstreamedRequest({ ...h, inObjectId, attributeId })
    )
    this.check(res)
    return readGetVarSubstreamedResponse(res.reader).value
  }

  async setAttribute(inObjectId, attributeId, value) {
    const res = await this.call(FUNCTION.SET_VARIABLE, PROTOCOL.V2, (h) =>
      setVariableRequest({ ...h, inObjectId, attributeId, value })
    )
    return res
  }

  async readProtectionLevel() {
    try {
      const value = await this.getAttribute(this.sessionId, IDS.EffectiveProtectionLevel)
      return Number(value?.value) || null
    } catch {
      return null
    }
  }

  /** Authentification par mot de passe (ancienne ou nouvelle méthode selon le firmware). */
  async legitimate(password, username = '') {
    const challengeValue = await this.getAttribute(this.sessionId, IDS.ServerSessionRequest)
    const challenge = Buffer.from(challengeValue?.value ?? [])
    if (challenge.length < 16) throw new Error(t('s7.plus.errors.challenge'))
    let res
    if (legitimationMethod(this.identity?.raw) === 'legacy' && !username) {
      const hash = sha1(Buffer.from(password, 'utf8'))
      if (hash.length !== challenge.length) throw new Error(t('s7.plus.errors.challenge'))
      const response = hash.map((b, i) => b ^ challenge[i])
      res = await this.setAttribute(this.sessionId, IDS.ServerSessionResponse, {
        type: 'USInt',
        array: true,
        value: [...response]
      })
    } else {
      const payload = new Writer()
      writeValue(payload, {
        type: 'Struct',
        id: IDS.LegitimationPayloadStruct,
        elements: [
          [
            IDS.LegitimationPayloadType,
            { type: 'UDInt', value: username ? LEGITIMATION_TYPE.NEW : LEGITIMATION_TYPE.LEGACY }
          ],
          [IDS.LegitimationPayloadUsername, { type: 'Blob', rootId: 0, value: Buffer.from(username, 'utf8') }],
          [
            IDS.LegitimationPayloadPassword,
            {
              type: 'Blob',
              rootId: 0,
              value: username ? Buffer.from(password, 'utf8') : sha1(Buffer.from(password, 'utf8'))
            }
          ]
        ]
      })
      // Clé : SHA-256 de la clé dérivée de la session TLS, renouvelée à chaque tentative.
      this.omsKey = sha256(this.omsKey ?? this.channel.exportKeyingMaterial(32, OMS_EXPORTER_LABEL))
      const cipher = createCipheriv('aes-256-cbc', this.omsKey, challenge.subarray(0, 16))
      const encrypted = Buffer.concat([cipher.update(payload.buffer()), cipher.final()])
      res = await this.setAttribute(this.sessionId, IDS.Legitimate, { type: 'Blob', rootId: 0, value: encrypted })
    }
    if (returnCode(res.returnValue) < 0) throw new Error(t('s7.plus.errors.wrongPassword'))
    this.legitimated = true
  }

  /** État de la CPU : 'run', 'stop' ou 'unknown'. */
  async readCpuState() {
    const value = await this.getAttribute(IDS.TheCPUexecUnit, IDS.CPUexecUnitOperatingStateReq)
    const state = Number(value?.value)
    this.cpuState = state === OPERATING_STATE.RUN ? 'run' : state === OPERATING_STATE.STOP ? 'stop' : 'unknown'
    this.onStatus(this.status())
    return this.cpuState
  }

  /** Passage en RUN ou en STOP (accès complet requis). */
  async setCpuState(state) {
    if (!['run', 'stop'].includes(state)) throw new Error(t('s7.plus.errors.invalidCpuState'))
    const res = await this.setAttribute(IDS.TheCPUexecUnit, IDS.CPUexecUnitOperatingStateReq, {
      type: 'DInt',
      value: state === 'run' ? OPERATING_STATE.RUN : OPERATING_STATE.STOP
    })
    this.check(res)
    return this.readCpuState().catch(() => 'unknown')
  }

  // --- Exploration -----------------------------------------------------------------------------

  async explore(exploreId, attributes = []) {
    const res = await this.call(FUNCTION.EXPLORE, PROTOCOL.V2, (h) => exploreRequest({ ...h, exploreId, attributes }))
    this.check(res)
    return readExploreResponse(res.reader).objects
  }

  /**
   * Blocs de données (nom, numéro, référence de leurs informations de type) et zones I / Q / M.
   * La référence des informations de type d'un DB est la valeur de son LID 1.
   */
  async browse({ refresh = false } = {}) {
    if (this.blocks && !refresh) return this.browseResult()
    const objects = await this.explore(IDS.ThePLCProgram, [IDS.ObjectVariableTypeName, IDS.BlockNumber])
    const blocks = []
    for (const obj of walkObjects(objects)) {
      if (obj.classId !== IDS.DBClass || !isDbArea(obj.rid)) continue
      blocks.push({
        number: obj.rid & 0xffff,
        name: obj.attributes.get(IDS.ObjectVariableTypeName)?.value ?? `DB${obj.rid & 0xffff}`,
        rid: obj.rid,
        tiRid: null
      })
    }
    blocks.sort((a, b) => a.number - b.number)
    const refs = await this.readRaw(
      blocks.map((b) => ({ area: b.rid, subArea: IDS.DBValueActual, lids: [LID_TYPE_INFO] }))
    )
    blocks.forEach((b, i) => {
      if (refs[i].value?.type === 'RID') b.tiRid = refs[i].value.value
      else b.error = refs[i].error
    })
    this.blocks = blocks
    this.typeInfos.clear()
    this.resolved.clear()
    return this.browseResult()
  }

  browseResult() {
    return {
      blocks: this.blocks.map(({ number, name, tiRid, error }) => ({ number, name, tiRid, error: error ?? null })),
      areas: CONTROLLER_AREA_KEYS.map((key) => ({ key, tiRid: CONTROLLER_AREAS[key].typeInfo }))
    }
  }

  /**
   * Membres d'informations de type : [{ name, lid, softType, typeName, dataType, kind, count,
   * lowerBound, maxLength, relationId, readOnly }] ; `kind` : var, array, struct, structArray, unsupported.
   */
  async members(tiRid) {
    if (this.typeInfos.has(tiRid)) return this.typeInfos.get(tiRid)
    const objects = await this.explore(tiRid)
    const obj = [...walkObjects(objects)].find((o) => o.rid === tiRid) ?? objects[0]
    const vartypes = obj?.vartypes ?? []
    const names = obj?.varnames ?? []
    const members = vartypes.map((e, i) => {
      const kind = offsetInfoType(e)
      const o = e.offset ?? {}
      const dataType = typeOfSoftType(e.softType)
      const member = {
        name: names[i] ?? `LID_${e.lid}`,
        lid: e.lid,
        softType: e.softType,
        typeName: softTypeName(e.softType),
        dataType,
        readOnly: (e.attributes & TAG_ATTRIBUTE.HMI_READONLY) !== 0,
        kind: dataType ? 'var' : 'unsupported'
      }
      if ([OFFSET_INFO.STRING, OFFSET_INFO.STRUCT_ELEM_STRING].includes(kind)) member.maxLength = o.maxLength
      if ([OFFSET_INFO.ARRAY_1DIM, OFFSET_INFO.STRUCT_ELEM_ARRAY_1DIM].includes(kind)) {
        Object.assign(member, { kind: dataType ? 'array' : 'unsupported', lowerBound: o.lowerBound, count: o.count })
      }
      if ([OFFSET_INFO.ARRAY_MDIM, OFFSET_INFO.STRUCT_ELEM_ARRAY_MDIM].includes(kind)) member.kind = 'unsupported'
      if (
        [OFFSET_INFO.STRUCT, OFFSET_INFO.STRUCT_ELEM_STRUCT, OFFSET_INFO.FB_SFB].includes(kind) ||
        e.softType === SOFT_DATATYPE.Struct
      ) {
        Object.assign(member, { kind: o.relationId ? 'struct' : 'unsupported', relationId: o.relationId })
      }
      if ([OFFSET_INFO.STRUCT_1DIM, OFFSET_INFO.STRUCT_ELEM_STRUCT_1DIM].includes(kind)) {
        Object.assign(member, {
          kind: 'structArray',
          relationId: o.relationId,
          lowerBound: o.lowerBound,
          count: o.count
        })
      }
      return member
    })
    this.typeInfos.set(tiRid, members)
    return members
  }

  /**
   * Adresse d'un symbole (`"Bloc".Membre[2]`, variable API des I / Q / M) ou d'une chaîne d'accès
   * brute (`8A0E0001.A`) : { symbol, address, dataType, count, length, readOnly }.
   */
  async resolve(text) {
    const key = String(text ?? '').trim()
    if (this.resolved.has(key)) return this.resolved.get(key)
    const raw = parseAccessString(key)
    if (raw) {
      const subArea = isDbArea(raw.area) ? IDS.DBValueActual : IDS.ControllerAreaValueActual
      return { symbol: formatAccessString(raw.area, raw.lids), address: { ...raw, subArea }, dataType: null, count: 0 }
    }
    const segments = parseSymbol(key)
    await this.browse()
    const notFound = (name) => new Error(t('s7.plus.errors.symbolNotFound', { name, symbol: key }))
    const first = segments[0]
    const db = this.blocks.find((b) => b.name.toLowerCase() === first.name.toLowerCase())
    let area
    let tiRid
    let path
    if (db) {
      if (!db.tiRid) throw new Error(t('s7.plus.errors.blockNotAccessible', { name: db.name }))
      area = db.rid
      tiRid = db.tiRid
      path = segments.slice(1)
      if (first.indexes.length) throw notFound(first.name)
    } else {
      // Variable API : recherche dans les entrées, sorties puis mémentos.
      for (const k of CONTROLLER_AREA_KEYS) {
        const members = await this.members(CONTROLLER_AREAS[k].typeInfo).catch(() => [])
        if (members.some((m) => m.name.toLowerCase() === first.name.toLowerCase())) {
          area = CONTROLLER_AREAS[k].rid
          tiRid = CONTROLLER_AREAS[k].typeInfo
          break
        }
      }
      if (!area) throw notFound(first.name)
      path = segments
    }
    if (!path.length) throw new Error(t('s7.plus.errors.blockNotVariable', { symbol: key }))

    const lids = []
    let member = null
    let indexed = false
    for (const [i, segment] of path.entries()) {
      if (member) throw notFound(segment.name)
      const members = await this.members(tiRid)
      const found = members.find((m) => m.name.toLowerCase() === segment.name.toLowerCase())
      if (!found) throw notFound(segment.name)
      lids.push(found.lid)
      const last = i === path.length - 1
      if (segment.indexes.length) {
        if (!['array', 'structArray'].includes(found.kind) || segment.indexes.length !== 1) throw notFound(segment.name)
        const index = segment.indexes[0] - found.lowerBound
        if (index < 0 || index >= found.count)
          throw new Error(t('s7.plus.errors.indexOutOfRange', { name: found.name, index: segment.indexes[0] }))
        lids.push(index)
        if (found.kind === 'structArray') {
          // Élément d'un tableau de structures : identifiant supplémentaire 1, puis ses membres.
          lids.push(1)
          tiRid = found.relationId
          if (last) throw new Error(t('s7.plus.errors.structNotReadable', { symbol: key }))
          continue
        }
        indexed = true
        member = found
        continue
      }
      if (found.kind === 'struct') {
        if (last) throw new Error(t('s7.plus.errors.structNotReadable', { symbol: key }))
        tiRid = found.relationId
        continue
      }
      if (found.kind === 'unsupported' || found.kind === 'structArray')
        throw new Error(t('s7.plus.errors.typeNotSupported', { type: found.typeName, symbol: key }))
      member = found
    }
    const subArea = isDbArea(area) ? IDS.DBValueActual : IDS.ControllerAreaValueActual
    const result = {
      symbol: db ? formatSymbol([{ name: db.name, indexes: [] }, ...path]) : formatSymbol(path),
      access: formatAccessString(area, lids),
      address: { symbolCrc: 0, area, subArea, lids },
      dataType: member.dataType,
      count: member.kind === 'array' && !indexed ? member.count : 0,
      length: member.maxLength,
      readOnly: member.readOnly
    }
    this.resolved.set(key, result)
    return result
  }

  // --- Lecture / écriture ----------------------------------------------------------------------

  /** Lecture d'adresses, par requêtes d'au plus MAX_ITEMS : [{ value: PValue } | { error }]. */
  async readRaw(addresses) {
    const results = []
    for (let i = 0; i < addresses.length; i += MAX_ITEMS) {
      const chunk = addresses.slice(i, i + MAX_ITEMS)
      const res = await this.call(FUNCTION.GET_MULTI_VARIABLES, PROTOCOL.V2, (h) =>
        getMultiVariablesRequest({ ...h, addresses: chunk })
      )
      results.push(...readGetMultiVariablesResponse(res.reader, chunk.length).results)
    }
    return results
  }

  /** Lecture de variables résolues : [{ value, error }] dans l'ordre. */
  async readResolved(list) {
    const raw = await this.readRaw(list.map((r) => r.address))
    return raw.map((x, i) => {
      if (x.error !== undefined) return { value: null, error: describeItemError(x.error) }
      try {
        const { dataType, count } = list[i]
        return { value: dataType ? fromWire(dataType, x.value, { count }) : plainValue(x.value), error: null }
      } catch (err) {
        return { value: null, error: err.message }
      }
    })
  }

  /** Lit une variable par son symbole ou sa chaîne d'accès : { symbol, access, dataType, value }. */
  async readValue(text) {
    const target = await this.resolve(text)
    const [result] = await this.readResolved([target])
    if (result.error) throw new Error(result.error)
    return {
      symbol: target.symbol,
      access: target.access ?? target.symbol,
      dataType: target.dataType,
      value: result.value
    }
  }

  /** Écrit une variable (valeur saisie convertie selon son type) ; retourne la valeur écrite. */
  async writeValue(text, raw) {
    const target = await this.resolve(text)
    if (!target.dataType) throw new Error(t('s7.plus.errors.rawWrite'))
    const value = target.count
      ? parseArrayInput(target.dataType, raw, target.count)
      : parseInput(target.dataType, raw, { length: target.length })
    const pv = toWire(target.dataType, value, { count: target.count, length: target.length })
    const res = await this.call(FUNCTION.SET_MULTI_VARIABLES, PROTOCOL.V2, (h) =>
      setMultiVariablesRequest({ ...h, addresses: [target.address], values: [pv] })
    )
    const { errors } = readSetMultiVariablesResponse(res.reader)
    if (errors.length) throw new Error(describeItemError(errors[0].error))
    return value
  }

  // --- Surveillance périodique ----------------------------------------------------------------

  async addWatch(item) {
    const symbol = String(item.symbol ?? '').trim()
    let dataType = item.dataType ?? null
    let display = symbol
    if (this.connected) {
      const target = await this.resolve(symbol)
      dataType = target.count ? `Array of ${target.dataType}` : target.dataType
      display = target.symbol
    } else {
      parseAccessString(symbol) ?? parseSymbol(symbol)
    }
    const watch = { id: item.id ?? randomUUID(), symbol: display, dataType, label: item.label || '' }
    this.watches.set(watch.id, watch)
    this.onWatches([...this.watches.values()])
    this.onStatus(this.status())
    this.poll()
    return this.status()
  }

  removeWatch(id) {
    this.watches.delete(id)
    this.last.delete(id)
    this.onWatches([...this.watches.values()])
    this.onStatus(this.status())
    return this.status()
  }

  /** Surveillances enregistrées, restaurées au démarrage (les symboles invalides sont ignorés). */
  restoreWatches(list = []) {
    for (const item of Array.isArray(list) ? list : []) {
      try {
        if (!item?.id) continue
        parseAccessString(item.symbol) ?? parseSymbol(item.symbol)
        this.watches.set(item.id, {
          id: item.id,
          symbol: item.symbol,
          dataType: item.dataType ?? null,
          label: item.label ?? ''
        })
      } catch {
        // surveillance d'une version antérieure devenue invalide
      }
    }
  }

  setPollInterval(ms) {
    const n = Number(ms)
    if (!Number.isFinite(n) || n < 50) throw new Error(t('s7.plus.errors.minPoll'))
    this.config = { ...(this.config ?? DEFAULT_CLIENT_CONFIG), pollInterval: n }
    if (this.connected) this.startPolling()
    this.onStatus(this.status())
    return this.status()
  }

  startPolling() {
    clearInterval(this.pollTimer)
    this.pollTimer = setInterval(() => this.poll(), Math.max(50, Number(this.config.pollInterval) || 500))
  }

  async poll() {
    if (this.polling || !this.connected || !this.watches.size) return
    this.polling = true
    try {
      const watches = [...this.watches.values()]
      const time = new Date().toISOString()
      const targets = []
      const results = new Array(watches.length)
      for (const [i, w] of watches.entries()) {
        try {
          targets.push({ i, target: await this.resolve(w.symbol) })
        } catch (err) {
          results[i] = { value: null, error: err.message }
        }
      }
      try {
        const values = await this.readResolved(targets.map((x) => x.target))
        targets.forEach(({ i }, k) => (results[i] = values[k]))
      } catch (err) {
        targets.forEach(({ i }) => (results[i] = { value: null, error: err.message }))
      }
      watches.forEach((w, i) => this.received({ id: w.id, ...results[i], time }))
    } finally {
      this.polling = false
    }
  }

  received(data) {
    if (this.watches.has(data.id)) this.last.set(data.id, data)
    this.onData(data)
  }
}

/** Version et suite TLS négociées, certificat de la CPU (nom, empreinte SHA-256). */
function describeTls(socket) {
  const cert = socket.getPeerCertificate?.() ?? {}
  return {
    protocol: socket.getProtocol?.() ?? null,
    cipher: socket.getCipher?.()?.name ?? null,
    subject: cert.subject?.CN ?? null,
    issuer: cert.issuer?.CN ?? null,
    validTo: cert.valid_to ? new Date(cert.valid_to).toISOString() : null,
    thumbprint: cert.fingerprint256 ? cert.fingerprint256.replaceAll(':', '').toLowerCase() : null
  }
}
