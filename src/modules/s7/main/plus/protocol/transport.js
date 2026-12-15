/**
 * Transport S7CommPlus : ISO-on-TCP (RFC 1006) puis, après l'échange InitSsl, TLS 1.3 porté par
 * les TPDU de données COTP.
 *
 *   TPKT  : 03 00 <longueur totale>
 *   COTP  : CR (0xE0) / CC (0xD0) avec les TSAP, DT (0xF0) pour les données
 *   S7+   : trames 72 <version> <longueur> <données>, la dernière suivie de 72 <version> 00 00
 *
 * Un message S7CommPlus est découpé en trames d'au plus FRAGMENT_SIZE octets de données, pour que
 * chaque trame chiffrée tienne dans une TPDU de 1024 octets.
 */
import { EventEmitter } from 'events'
import { Duplex } from 'stream'
import tls from 'tls'
import { PROTOCOL } from './ids.js'
import { ProtocolError } from './codec.js'

export const COTP = { CR: 0xe0, CC: 0xd0, DT: 0xf0, DR: 0x80 }

/** Taille de TPDU négociée (code 0x0A : 1024 octets). */
export const TPDU_SIZE = 1024
const TPDU_SIZE_CODE = 0x0a
/** TPKT (4) + COTP DT (3) + en-tête TLS (5) + étiquette GCM et type (17) + en-tête et fin S7+ (4 + 4). */
export const FRAGMENT_SIZE = TPDU_SIZE - 4 - 3 - 5 - 17 - 4 - 4
const MAX_TPKT = 65535

/** TSAP distants des CPU S7-1200 / 1500 : connexion IHM ou ingénierie (chaînes ASCII). */
export const REMOTE_TSAPS = { HMI: 'SIMATIC-ROOT-HMI', ES: 'SIMATIC-ROOT-ES' }
export const LOCAL_TSAP = 0x0600

export function tpkt(payload) {
  const header = Buffer.from([0x03, 0x00, 0, 0])
  header.writeUInt16BE(payload.length + 4, 2)
  return Buffer.concat([header, payload])
}

/** Découpe un flux TCP en trames TPKT complètes (sans leur en-tête). */
export class TpktReader {
  buffer = Buffer.alloc(0)

  push(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk
    const frames = []
    while (this.buffer.length >= 4) {
      if (this.buffer[0] !== 0x03) throw new ProtocolError('TPKT invalide')
      const length = this.buffer.readUInt16BE(2)
      if (length < 7 || length > MAX_TPKT) throw new ProtocolError(`Longueur TPKT invalide : ${length}`)
      if (this.buffer.length < length) break
      frames.push(this.buffer.subarray(4, length))
      this.buffer = this.buffer.subarray(length)
    }
    return frames
  }
}

/** Demande de connexion COTP : TSAP local (2 octets) et TSAP distant (chaîne ou octets). */
export function connectRequest(localTsap = LOCAL_TSAP, remoteTsap = REMOTE_TSAPS.HMI) {
  const remote = Buffer.from(remoteTsap, 'latin1')
  const params = Buffer.concat([
    Buffer.from([0xc0, 1, TPDU_SIZE_CODE, 0xc1, 2, (localTsap >> 8) & 0xff, localTsap & 0xff, 0xc2, remote.length]),
    remote
  ])
  const head = Buffer.from([6 + params.length, COTP.CR, 0, 0, 0, 1, 0])
  return tpkt(Buffer.concat([head, params]))
}

/** TPDU COTP : { type, last, payload } pour DT, { type, srcRef, dstRef, params } sinon. */
export function parseCotp(frame) {
  const li = frame[0]
  const type = frame[1] & 0xf0
  if (li + 1 > frame.length) throw new ProtocolError('COTP tronqué')
  if (type === COTP.DT) return { type, last: (frame[2] & 0x80) !== 0, payload: frame.subarray(li + 1) }
  const result = { type, dstRef: frame.readUInt16BE(2), srcRef: frame.readUInt16BE(4), params: {} }
  for (let i = 7; i + 2 <= li + 1;) {
    const code = frame[i]
    const len = frame[i + 1]
    result.params[code] = frame.subarray(i + 2, i + 2 + len)
    i += 2 + len
  }
  return result
}

/** Confirmation de connexion : reprend les TSAP et la taille de TPDU de la demande. */
export function connectConfirm(cr, srcRef = 0x0001) {
  const parts = []
  for (const code of [0xc0, 0xc1, 0xc2]) {
    const value = cr.params[code]
    if (value) parts.push(Buffer.from([code, value.length]), value)
  }
  const body = Buffer.concat(parts)
  const head = Buffer.from([6 + body.length, COTP.CC, cr.srcRef >> 8, cr.srcRef & 0xff, srcRef >> 8, srcRef & 0xff, 0])
  return tpkt(Buffer.concat([head, body]))
}

/** Données dans des TPDU DT d'au plus TPDU_SIZE octets (fin de message sur la dernière). */
export function dataFrames(payload) {
  const max = TPDU_SIZE - 3
  const frames = []
  for (let offset = 0; offset < payload.length || !frames.length; offset += max) {
    const part = payload.subarray(offset, offset + max)
    const last = offset + max >= payload.length
    frames.push(tpkt(Buffer.concat([Buffer.from([0x02, COTP.DT, last ? 0x80 : 0x00]), part])))
  }
  return frames
}

/** Texte lisible d'un TSAP reçu : chaîne ASCII, ou octets en hexadécimal. */
export function formatTsap(buf) {
  if (!buf?.length) return '—'
  if ([...buf].every((b) => b >= 0x20 && b < 0x7f)) return buf.toString('latin1')
  return [...buf].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('.')
}

// --- Trames S7CommPlus --------------------------------------------------------------------------

/** Trames d'un message : en-tête et données, fin de message après la dernière. */
export function s7Frames(version, data) {
  const frames = []
  for (let offset = 0; offset < data.length || !frames.length; offset += FRAGMENT_SIZE) {
    const part = data.subarray(offset, offset + FRAGMENT_SIZE)
    const header = Buffer.from([0x72, version, part.length >> 8, part.length & 0xff])
    const last = offset + FRAGMENT_SIZE >= data.length
    frames.push(Buffer.concat(last ? [header, part, Buffer.from([0x72, version, 0, 0])] : [header, part]))
  }
  return frames
}

/** Réassemble les messages S7CommPlus d'un flux (TLS ou données COTP) : { version, data, event }. */
export class MessageReader {
  buffer = Buffer.alloc(0)
  parts = []

  push(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk
    const messages = []
    while (this.buffer.length >= 4) {
      if (this.buffer[0] !== 0x72) throw new ProtocolError('Trame S7CommPlus invalide')
      const version = this.buffer[1]
      const length = this.buffer.readUInt16BE(2)
      if (length === 0) {
        // Fin de message.
        messages.push({ version, data: Buffer.concat(this.parts) })
        this.parts = []
        this.buffer = this.buffer.subarray(4)
        continue
      }
      if (this.buffer.length < 4 + length) break
      const data = this.buffer.subarray(4, 4 + length)
      this.buffer = this.buffer.subarray(4 + length)
      // Événement système (0xFE) : une seule trame, sans fin de message.
      if (version === PROTOCOL.SYSTEM_EVENT) messages.push({ version, data: Buffer.from(data), event: true })
      else this.parts.push(Buffer.from(data))
    }
    return messages
  }
}

// --- Canal : COTP puis TLS -------------------------------------------------------------------

/** Flux des données COTP, sur lequel TLS est établi. */
class CotpStream extends Duplex {
  constructor(write) {
    super()
    this.send = write
  }

  _write(chunk, _encoding, callback) {
    this.send(chunk)
    callback()
  }

  _read() {}
}

/**
 * Canal S7CommPlus sur une socket TCP. Événements : `cotp` (CR, CC, DR reçus), `message`
 * ({ version, data } complet), `secure` (TLS établi), `error`, `close`.
 */
export class Channel extends EventEmitter {
  tls = null
  stream = null

  constructor(socket) {
    super()
    this.socket = socket
    const frames = new TpktReader()
    this.reader = new MessageReader()
    socket.on('data', (chunk) => {
      try {
        for (const frame of frames.push(chunk)) this.onFrame(parseCotp(frame))
      } catch (err) {
        this.fail(err)
      }
    })
    socket.on('error', (err) => this.emit('error', err))
    socket.on('close', () => {
      this.stream?.push(null)
      this.emit('close')
    })
  }

  get secure() {
    return !!this.tls?.encrypted && this.tlsReady
  }

  fail(err) {
    this.emit('error', err)
    this.socket.destroy()
  }

  onFrame(cotp) {
    if (cotp.type !== COTP.DT) return this.emit('cotp', cotp)
    if (this.stream) this.stream.push(Buffer.from(cotp.payload))
    else this.onPlain(cotp.payload)
  }

  onPlain(chunk) {
    for (const message of this.reader.push(chunk)) this.emit('message', message)
  }

  writeRaw(buf) {
    if (!this.socket.destroyed) this.socket.write(buf)
  }

  /** Envoie un message S7CommPlus (chiffré une fois TLS établi). */
  send(version, data) {
    for (const frame of s7Frames(version, data)) {
      if (this.tls) this.tls.write(frame)
      else for (const dt of dataFrames(frame)) this.writeRaw(dt)
    }
  }

  /** Les données COTP passent désormais par TLS (à appeler avant que le pair ne commence la négociation). */
  routeToTls() {
    this.reader = new MessageReader()
    this.stream = new CotpStream((chunk) => {
      for (const dt of dataFrames(chunk)) this.writeRaw(dt)
    })
    this.stream.on('error', () => {})
  }

  attachTls(socket) {
    this.tls = socket
    socket.on('data', (chunk) => {
      try {
        this.onPlain(chunk)
      } catch (err) {
        this.fail(err)
      }
    })
    socket.on('error', (err) => this.fail(err))
    socket.once('secure', () => {
      this.tlsReady = true
      this.emit('secure')
    })
  }

  /** Côté client : négociation TLS 1.3 ; résout avec la socket TLS une fois établie. */
  startTlsClient({ timeout = 5000, servername } = {}) {
    this.routeToTls()
    return new Promise((resolve, reject) => {
      const socket = tls.connect({
        socket: this.stream,
        minVersion: 'TLSv1.3',
        ciphers: 'TLS_AES_256_GCM_SHA384:TLS_AES_128_GCM_SHA256',
        // Les CPU présentent un certificat propre au projet TIA, rarement signé par une autorité connue :
        // l'empreinte est vérifiée par le client (épinglage) si elle est renseignée.
        rejectUnauthorized: false,
        servername
      })
      const timer = setTimeout(() => {
        socket.destroy()
        reject(new ProtocolError('TLS timeout'))
      }, timeout)
      socket.once('secureConnect', () => {
        clearTimeout(timer)
        this.tlsReady = true
        resolve(socket)
      })
      socket.once('error', (err) => {
        clearTimeout(timer)
        reject(err)
      })
      this.tls = socket
      socket.on('data', (chunk) => {
        try {
          this.onPlain(chunk)
        } catch (err) {
          this.fail(err)
        }
      })
    })
  }

  /** Côté automate simulé : TLS serveur avec le certificat fourni. */
  startTlsServer({ cert, key }) {
    this.routeToTls()
    const socket = new tls.TLSSocket(this.stream, {
      isServer: true,
      secureContext: tls.createSecureContext({ cert, key, minVersion: 'TLSv1.3' })
    })
    this.attachTls(socket)
    return socket
  }

  /** Clé dérivée de la session TLS (authentification par mot de passe, nouvelle méthode). */
  exportKeyingMaterial(length, label) {
    if (!this.tls) throw new ProtocolError('TLS non établi')
    return this.tls.exportKeyingMaterial(length, label)
  }

  destroy() {
    this.tls?.destroy()
    this.socket.destroy()
  }
}
