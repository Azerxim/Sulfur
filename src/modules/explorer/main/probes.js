import dgram from 'dgram'
import http from 'http'
import https from 'https'
import net from 'net'
import tls from 'tls'
import { randomBytes } from 'crypto'
import mqttPacket from 'mqtt-packet'
import snmp from 'net-snmp'
import { MessageSecurityMode, OPCUAClient, SecurityPolicy } from 'node-opcua'
import {
  encodeFrame,
  FrameReader,
  identificationRequest,
  ModbusException,
  parseResponse
} from '@modules/modbus/main/protocol'
import { S7Client } from '@modules/s7/main/client'
import { t } from '../shared/i18n'

/**
 * Sondes de l'Explorateur réseau : ouverture d'un port TCP, puis identification de l'équipement
 * par service (une requête de lecture, jamais d'écriture). Les services UDP sont détectés par la
 * réponse à leur requête d'identification. Toutes les sondes respectent un délai d'attente et
 * libèrent leur socket, même en cas d'erreur.
 */

/** Taille maximale lue d'une bannière ou d'une page HTTP. */
const MAX_READ = 64 * 1024

/** Délai d'attente dépassé (pas de réponse), à distinguer d'une réponse invalide. */
export class ProbeTimeout extends Error {
  constructor() {
    super(t('explorer.errors.timeout'))
  }
}

// --- TCP ---------------------------------------------------------------------------------------

/** Connexion TCP (ou TLS, certificat non vérifié) : la socket ouverte, ou une erreur. */
export function openTcp(host, port, timeout, { secure = false } = {}) {
  return new Promise((resolve, reject) => {
    const socket = secure
      ? tls.connect({ host, port, rejectUnauthorized: false, servername: undefined })
      : net.connect({ host, port })
    const timer = setTimeout(() => socket.destroy(new ProbeTimeout()), timeout)
    socket.once(secure ? 'secureConnect' : 'connect', () => {
      clearTimeout(timer)
      socket.off('error', onError)
      socket.on('error', () => {})
      socket.setNoDelay(true)
      resolve(socket)
    })
    const onError = (err) => {
      clearTimeout(timer)
      socket.destroy()
      reject(err)
    }
    socket.once('error', onError)
  })
}

/** Port TCP ouvert (connexion acceptée) ? */
export async function isTcpOpen(host, port, timeout) {
  try {
    const socket = await openTcp(host, port, timeout)
    socket.destroy()
    return true
  } catch {
    return false
  }
}

/**
 * Envoie `request` (facultatif) puis lit la réponse jusqu'à ce que `complete(buffer)` retourne
 * autre chose que undefined ; rejette au bout de `timeout` ou à la fermeture sans réponse complète.
 */
export function exchange(socket, request, complete, timeout) {
  return new Promise((resolve, reject) => {
    let buffer = Buffer.alloc(0)
    const finish = (fn, value) => {
      clearTimeout(timer)
      socket.off('data', onData)
      socket.off('close', onClose)
      fn(value)
    }
    const onData = (chunk) => {
      buffer = Buffer.concat([buffer, chunk]).subarray(0, MAX_READ)
      try {
        const result = complete(buffer)
        if (result !== undefined) finish(resolve, result)
      } catch (err) {
        finish(reject, err)
      }
    }
    const onClose = () => finish(reject, new Error(t('explorer.errors.closed')))
    const timer = setTimeout(() => finish(reject, new ProbeTimeout()), timeout)
    socket.on('data', onData)
    socket.once('close', onClose)
    if (request) socket.write(request)
  })
}

/** Exécute `fn(socket)` sur une connexion ouverte pour l'occasion, puis la ferme. */
async function withSocket(host, port, timeout, fn, options) {
  const socket = await openTcp(host, port, timeout, options)
  try {
    return await fn(socket)
  } finally {
    socket.destroy()
  }
}

/** Rejette au bout de `timeout` ms si `promise` n'est pas réglée. */
function withTimeout(promise, timeout) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new ProbeTimeout()), timeout)
    })
  ]).finally(() => clearTimeout(timer))
}

/** Texte lisible : caractères imprimables, espaces regroupés, longueur bornée. */
export const printable = (text, max = 200) =>
  String(text ?? '')
    .replace(/[^\x20-\x7e\u00a0-\uffff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

// --- Modbus TCP (fonction 43 / 14) ---------------------------------------------------------------

/** Objets de l'identification Modbus : identifiant → champ. */
const MODBUS_OBJECTS = {
  0: 'vendor',
  1: 'productCode',
  2: 'revision',
  3: 'vendorUrl',
  4: 'productName',
  5: 'modelName',
  6: 'applicationName'
}

/**
 * Identification Modbus : lecture régulière (code 2) puis basique (code 1) de l'identification de
 * l'équipement, pour chaque Unit ID jusqu'à la première réponse. Un équipement qui répond par une
 * exception est bien un équipement Modbus, sans identification.
 */
export async function identifyModbus(host, port, { unitIds = [1], timeout }) {
  return withSocket(host, port, timeout, async (socket) => {
    let transactionId = 0
    const request = async (unitId, pdu) => {
      const id = ++transactionId & 0xffff
      const frame = await exchange(
        socket,
        encodeFrame(id, unitId, pdu),
        (buffer) => new FrameReader().push(buffer).find((f) => f.transactionId === id),
        timeout
      )
      return parseResponse(pdu, frame.pdu)
    }
    let exception = null
    for (const unitId of unitIds) {
      for (const code of [2, 1]) {
        try {
          const identity = { unitId }
          let objectId = 0
          // Réponse découpée (« more follows ») : au plus quelques requêtes.
          for (let i = 0; i < 4; i++) {
            const res = await request(unitId, identificationRequest(code, objectId))
            for (const { id, value } of res.objects)
              if (MODBUS_OBJECTS[id]) identity[MODBUS_OBJECTS[id]] = printable(value)
            if (!res.moreFollows) break
            objectId = res.nextObjectId
          }
          return identity
        } catch (err) {
          // Pas de réponse pour ce Unit ID (passerelle sans esclave) : Unit ID suivant.
          if (err instanceof ProbeTimeout) break
          if (!(err instanceof ModbusException)) throw err
          exception = exception ?? { unitId, exception: err.message }
        }
      }
    }
    if (exception) return { ...exception, identification: false }
    throw new Error(t('explorer.errors.noResponse'))
  })
}

// --- Siemens S7 (SZL) ----------------------------------------------------------------------------

/**
 * Identification S7 : connexion ISO (rack 0, emplacements essayés dans l'ordre) puis lecture des
 * listes d'état système (référence, nom, type, numéro de série, version, état RUN / STOP).
 */
export async function identifyS7(host, port, { slots = [0, 1, 2], timeout }) {
  let lastError = null
  for (const slot of slots) {
    const client = new S7Client()
    try {
      await client.connect({ host, port, rack: 0, slot, connectionType: 'PG', timeout })
      const { identity, cpuState, pduSize } = client.status()
      return { rack: 0, slot, ...identity, cpuState, pduSize }
    } catch (err) {
      lastError = err
    } finally {
      await client.disconnect().catch(() => {})
    }
  }
  throw lastError ?? new Error(t('explorer.errors.noResponse'))
}

// --- OPC UA (FindServers, GetEndpoints) ----------------------------------------------------------

/**
 * Identification OPC UA, sans session : description de l'application (FindServers) et modes de
 * sécurité proposés (GetEndpoints). `certificateManager` : gestionnaire node-opcua du module.
 */
export async function identifyOpcua(host, port, { timeout, certificateManager, applicationName, applicationUri }) {
  const endpointUrl = `opc.tcp://${host}:${port}`
  const client = OPCUAClient.create({
    applicationName,
    applicationUri,
    endpointMustExist: false,
    securityMode: MessageSecurityMode.None,
    securityPolicy: SecurityPolicy.None,
    clientCertificateManager: certificateManager,
    transportTimeout: timeout,
    connectionStrategy: { maxRetry: 0, initialDelay: 100, maxDelay: 200 }
  })
  try {
    await withTimeout(client.connect(endpointUrl), timeout * 2)
    const [servers, endpoints] = await withTimeout(
      Promise.all([client.findServers().catch(() => []), client.getEndpoints().catch(() => [])]),
      timeout * 2
    )
    const server = servers[0] ?? endpoints[0]?.server
    const security = [
      ...new Set(
        endpoints.map((e) => {
          const mode = MessageSecurityMode[e.securityMode]
          const policy = e.securityPolicyUri?.split('#')[1] ?? 'None'
          return mode === 'None' ? 'None' : `${mode} · ${policy}`
        })
      )
    ]
    return {
      endpointUrl,
      applicationName: printable(server?.applicationName?.text),
      applicationUri: printable(server?.applicationUri),
      productUri: printable(server?.productUri),
      endpoints: endpoints.length,
      security: security.join(', ')
    }
  } finally {
    await client.disconnect().catch(() => {})
  }
}

// --- EtherNet/IP (ListIdentity) -------------------------------------------------------------------

/** Requête d'encapsulation ListIdentity (commande 0x63, sans données). */
export function listIdentityRequest() {
  const frame = Buffer.alloc(24)
  frame.writeUInt16LE(0x63, 0)
  return frame
}

/** Réponse ListIdentity : identité du premier élément (type 0x0C), ou undefined si incomplète. */
export function parseListIdentity(buffer) {
  if (buffer.length < 24) return undefined
  const length = buffer.readUInt16LE(2)
  if (buffer.length < 24 + length) return undefined
  if (buffer.readUInt16LE(0) !== 0x63 || length < 2) throw new Error(t('explorer.errors.invalidResponse'))
  const body = buffer.subarray(24, 24 + length)
  if (body.readUInt16LE(0) < 1 || body.readUInt16LE(2) !== 0x0c) throw new Error(t('explorer.errors.invalidResponse'))
  const item = body.subarray(6, 6 + body.readUInt16LE(4))
  // Version (2), adresse (16), fabricant, type, code produit, révision, état, n° de série, nom.
  if (item.length < 33) throw new Error(t('explorer.errors.invalidResponse'))
  const nameLength = item[32]
  return {
    vendorId: item.readUInt16LE(18),
    deviceType: item.readUInt16LE(20),
    productCode: item.readUInt16LE(22),
    revision: `${item[24]}.${item[25]}`,
    serialNumber: `0x${item.readUInt32LE(28).toString(16).padStart(8, '0').toUpperCase()}`,
    productName: printable(item.subarray(33, 33 + nameLength).toString('latin1'))
  }
}

export const identifyEnip = (host, port, { timeout }) =>
  withSocket(host, port, timeout, (socket) => exchange(socket, listIdentityRequest(), parseListIdentity, timeout))

// --- IEC 60870-5-104 (TESTFR) ---------------------------------------------------------------------

const TESTFR_ACT = Buffer.from([0x68, 0x04, 0x43, 0x00, 0x00, 0x00])

/** IEC 104 : trame de test (TESTFR act) ; la confirmation (TESTFR con) signe une station 104. */
export const identifyIec104 = (host, port, { timeout }) =>
  withSocket(host, port, timeout, (socket) =>
    exchange(
      socket,
      TESTFR_ACT,
      (buffer) => {
        for (let i = 0; i + 6 <= buffer.length; i++) {
          if (buffer[i] === 0x68 && buffer[i + 1] === 0x04 && buffer[i + 2] === 0x83) return { testFrame: true }
        }
        return undefined
      },
      timeout
    )
  )

// --- MQTT (CONNECT / CONNACK) ---------------------------------------------------------------------

const CONNACK_CODES = {
  0: 'accepted',
  1: 'protocol',
  2: 'identifier',
  3: 'unavailable',
  4: 'credentials',
  5: 'notAuthorized'
}

/**
 * MQTT : connexion 3.1.1 sans identifiants (identifiant de client aléatoire), réponse CONNACK puis
 * déconnexion. Le code de retour indique si le broker accepte les clients anonymes.
 */
export async function identifyMqtt(host, port, { timeout, secure = false }) {
  return withSocket(
    host,
    port,
    timeout,
    async (socket) => {
      const parser = mqttPacket.parser({ protocolVersion: 4 })
      let connack = null
      parser.on('packet', (packet) => {
        if (packet.cmd === 'connack') connack = packet
      })
      const request = mqttPacket.generate({
        cmd: 'connect',
        protocolId: 'MQTT',
        protocolVersion: 4,
        clean: true,
        keepalive: 10,
        clientId: `sulfur-explorer-${randomBytes(4).toString('hex')}`
      })
      const packet = await exchange(
        socket,
        request,
        (buffer) => {
          parser.parse(buffer)
          return connack ?? undefined
        },
        timeout
      )
      if (packet.returnCode === 0) socket.write(mqttPacket.generate({ cmd: 'disconnect' }))
      return {
        protocol: 'MQTT 3.1.1',
        tls: secure,
        result: CONNACK_CODES[packet.returnCode] ?? String(packet.returnCode)
      }
    },
    { secure }
  )
}

// --- HTTP / HTTPS ---------------------------------------------------------------------------------

/** Requête GET / : code de réponse, en-tête Server, titre de la page, certificat en HTTPS. */
function httpGet(host, port, { timeout, secure }) {
  return new Promise((resolve, reject) => {
    const req = (secure ? https : http).request({
      host,
      port,
      method: 'GET',
      path: '/',
      timeout,
      rejectUnauthorized: false,
      headers: { 'User-Agent': 'Sulfur network explorer', Accept: 'text/html,*/*', Connection: 'close' }
    })
    const timer = setTimeout(() => req.destroy(new ProbeTimeout()), timeout * 2)
    req.on('timeout', () => req.destroy(new ProbeTimeout()))
    req.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    req.on('response', (res) => {
      const identity = { secure, status: res.statusCode, server: printable(res.headers.server) }
      if (res.headers.location) identity.location = printable(res.headers.location)
      if (secure) {
        const cert = res.socket.getPeerCertificate?.()
        if (cert?.subject) {
          identity.certificate = printable(cert.subject.CN ?? cert.subject.O)
          identity.issuer = printable(cert.issuer?.CN ?? cert.issuer?.O)
        }
      }
      let body = ''
      const done = () => {
        clearTimeout(timer)
        const title = body.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]
        if (title) identity.title = printable(title.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))
        req.destroy()
        resolve(identity)
      }
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        body += chunk
        if (body.length >= MAX_READ || /<\/title>/i.test(body)) done()
      })
      res.on('end', done)
      res.on('error', done)
    })
    req.end()
  })
}

/** HTTP ou HTTPS selon le port (`secure`) ; l'autre protocole est essayé si le premier échoue. */
export async function identifyHttp(host, port, { timeout, secure = false }) {
  try {
    return await httpGet(host, port, { timeout, secure })
  } catch (err) {
    try {
      return await httpGet(host, port, { timeout, secure: !secure })
    } catch {
      throw err
    }
  }
}

// --- Bannières (SSH, FTP, Telnet, VNC) ------------------------------------------------------------

/** Retire les négociations Telnet (IAC …) d'une bannière. */
export function stripTelnet(buffer) {
  const out = []
  for (let i = 0; i < buffer.length; i++) {
    if (buffer[i] !== 0xff) {
      out.push(buffer[i])
      continue
    }
    const command = buffer[i + 1]
    if (command === 0xff) {
      out.push(0xff)
      i++
    } else if (command === 0xfa) {
      // Sous-négociation : jusqu'à IAC SE.
      const end = buffer.indexOf(Buffer.from([0xff, 0xf0]), i + 2)
      i = end < 0 ? buffer.length : end + 1
    } else if (command >= 0xfb && command <= 0xfe) i += 2
    else i++
  }
  return Buffer.from(out)
}

/**
 * Première ligne envoyée par le serveur (SSH, FTP, VNC) ou texte d'accueil (Telnet), attendue au
 * plus `timeout` ms. Un service muet est signalé sans bannière.
 */
export async function readBanner(host, port, { timeout, telnet = false }) {
  return withSocket(host, port, timeout, async (socket) => {
    let banner = ''
    try {
      banner = await exchange(
        socket,
        null,
        (buffer) => {
          const text = (telnet ? stripTelnet(buffer) : buffer).toString('latin1')
          const line = text.match(/^[^\r\n]*[\r\n]/)?.[0]
          if (line && line.trim()) return line
          return buffer.length >= 512 ? text : undefined
        },
        timeout
      )
    } catch {
      // aucune bannière dans le délai : service ouvert mais muet
    }
    return banner ? { banner: printable(banner) } : { banner: null }
  })
}

// --- RDP (X.224) -----------------------------------------------------------------------------------

/** Demande de connexion X.224 avec négociation RDP (TLS et CredSSP proposés). */
const RDP_REQUEST = Buffer.from([
  0x03, 0x00, 0x00, 0x13, 0x0e, 0xe0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x08, 0x00, 0x03, 0x00, 0x00, 0x00
])
const RDP_PROTOCOLS = { 0: 'RDP', 1: 'TLS', 2: 'CredSSP', 8: 'CredSSP (EX)' }

export const identifyRdp = (host, port, { timeout }) =>
  withSocket(host, port, timeout, (socket) =>
    exchange(
      socket,
      RDP_REQUEST,
      (buffer) => {
        if (buffer.length < 4) return undefined
        const length = buffer.readUInt16BE(2)
        if (buffer.length < length) return undefined
        if (buffer[0] !== 0x03 || (buffer[5] & 0xf0) !== 0xd0) throw new Error(t('explorer.errors.invalidResponse'))
        // Réponse de négociation : type 2 (protocole choisi) ou 3 (échec).
        if (length >= 19 && buffer[11] === 0x02) {
          return { security: RDP_PROTOCOLS[buffer.readUInt32LE(15)] ?? String(buffer.readUInt32LE(15)) }
        }
        if (length >= 19 && buffer[11] === 0x03) return { security: null, failure: buffer.readUInt32LE(15) }
        return { security: 'RDP' }
      },
      timeout
    )
  )

// --- UDP -------------------------------------------------------------------------------------------

/** Envoie un datagramme et attend une réponse que `parse(message)` accepte (undefined : ignorée). */
export function udpRequest(host, port, request, parse, timeout) {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4')
    const finish = (fn, value) => {
      clearTimeout(timer)
      socket.close()
      fn(value)
    }
    const timer = setTimeout(() => finish(reject, new ProbeTimeout()), timeout)
    socket.on('error', (err) => finish(reject, err))
    socket.on('message', (message, remote) => {
      if (remote.address !== host) return
      try {
        const result = parse(message)
        if (result !== undefined) finish(resolve, result)
      } catch (err) {
        finish(reject, err)
      }
    })
    socket.send(request, port, host, (err) => err && finish(reject, err))
  })
}

/** NTP : requête client (mode 3, version 4) ; strate, référence, version et précision du serveur. */
export function parseNtp(message) {
  if (message.length < 48) return undefined
  const mode = message[0] & 0x07
  if (mode !== 4 && mode !== 5) return undefined
  const stratum = message[1]
  const ref = message.subarray(12, 16)
  return {
    version: (message[0] >> 3) & 0x07,
    stratum,
    reference: stratum <= 1 ? printable(ref.toString('latin1').replace(/\0+$/, '')) : [...ref].join('.'),
    precision: message.readInt8(3)
  }
}

export const NTP_REQUEST = (() => {
  const packet = Buffer.alloc(48)
  packet[0] = (0 << 6) | (4 << 3) | 3
  return packet
})()

export const identifyNtp = (host, port, { timeout }) => udpRequest(host, port, NTP_REQUEST, parseNtp, timeout)

/** BACnet/IP : Who-Is adressé à l'équipement (BVLC « Original-Unicast-NPDU »). */
export const WHO_IS = Buffer.from([0x81, 0x0a, 0x00, 0x0c, 0x01, 0x20, 0xff, 0xff, 0x00, 0xff, 0x10, 0x08])

/** Valeur entière non signée d'une balise d'application BACnet (1 à 4 octets). */
const readUnsigned = (buf, offset, length) => buf.readUIntBE(offset, length)

/** Réponse I-Am : instance de l'équipement, taille d'APDU, segmentation et fabricant. */
export function parseIAm(message) {
  if (message.length < 6 || message[0] !== 0x81) return undefined
  // NPDU : version, contrôle (adresses source / destination facultatives).
  let i = 4
  if (message[i] !== 0x01) return undefined
  const control = message[i + 1]
  i += 2
  if (control & 0x20) i += 3 + message[i + 2] // destination : réseau (2), longueur, adresse
  if (control & 0x08) i += 3 + message[i + 2] // source
  if (control & 0x20) i += 1 // nombre de sauts
  if (message[i] !== 0x10 || message[i + 1] !== 0x00) return undefined // Unconfirmed I-Am
  i += 2
  const tags = []
  while (i < message.length && tags.length < 4) {
    const length = message[i] & 0x07
    tags.push(readUnsigned(message, i + 1, Math.min(length, 4)))
    i += 1 + length
  }
  if (tags.length < 4) throw new Error(t('explorer.errors.invalidResponse'))
  return {
    deviceInstance: tags[0] & 0x3fffff,
    maxApdu: tags[1],
    segmentation: tags[2],
    vendorId: tags[3]
  }
}

export const identifyBacnet = (host, port, { timeout }) => udpRequest(host, port, WHO_IS, parseIAm, timeout)

/** OID lus par SNMP : description, identifiant d'objet, nom, emplacement, durée de fonctionnement. */
const SNMP_OIDS = {
  sysDescr: '1.3.6.1.2.1.1.1.0',
  sysObjectID: '1.3.6.1.2.1.1.2.0',
  sysName: '1.3.6.1.2.1.1.5.0',
  sysLocation: '1.3.6.1.2.1.1.6.0',
  sysContact: '1.3.6.1.2.1.1.4.0'
}

function snmpGet(host, port, community, version, timeout) {
  return new Promise((resolve, reject) => {
    const session = snmp.createSession(host, community, { port, timeout, retries: 0, version, transport: 'udp4' })
    session.on('error', () => {})
    session.get(Object.values(SNMP_OIDS), (err, varbinds) => {
      session.close()
      if (err) return reject(err)
      const identity = {}
      Object.keys(SNMP_OIDS).forEach((key, n) => {
        const vb = varbinds[n]
        if (!vb || snmp.isVarbindError(vb)) return
        identity[key] = printable(Buffer.isBuffer(vb.value) ? vb.value.toString('utf8') : String(vb.value), 400)
      })
      resolve(identity)
    })
  })
}

/**
 * SNMP : lecture du groupe « system » avec chaque communauté (v2c, puis v1 pour les agents qui
 * ignorent la v2c). Un agent qui ne répond
 * à aucune communauté n'est pas détecté (SNMP ne répond pas aux requêtes refusées).
 */
export async function identifySnmp(host, port, { communities = ['public'], timeout }) {
  let lastError = null
  for (const community of communities) {
    for (const [version, label] of [
      [snmp.Version2c, 'v2c'],
      [snmp.Version1, 'v1']
    ]) {
      try {
        return { version: label, community, ...(await snmpGet(host, port, community, version, timeout)) }
      } catch (err) {
        lastError = err
      }
    }
  }
  throw lastError ?? new Error(t('explorer.errors.noResponse'))
}
