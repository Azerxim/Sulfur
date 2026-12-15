/**
 * Fichier PKCS#12 (.p12 / .pfx, RFC 7292) : certificat, chaîne et clé privée protégés par mot de
 * passe.
 *  - Écriture (`createPkcs12`) aux mêmes paramètres qu'OpenSSL 3 : clé chiffrée en PBES2
 *    (PBKDF2-HMAC-SHA256, AES-256-CBC), intégrité par HMAC-SHA256. Accepté par Windows, Java,
 *    OpenSSL et les navigateurs.
 *  - Lecture (`readPkcs12`) des fichiers actuels (PBES2 : AES, 3DES) comme des anciens (PBE
 *    PKCS#12 : 3DES, RC2 ; Windows, OpenSSL 1.x, Java), intégrité vérifiée (HMAC SHA-1 à SHA-512).
 */

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPrivateKey,
  pbkdf2Sync,
  randomBytes,
  timingSafeEqual
} from 'crypto'
import { rc2CbcDecrypt } from './rc2'
import { t } from '../shared/i18n'

const ITERATIONS = 2048

const OID = {
  data: '1.2.840.113549.1.7.1',
  pkcs8ShroudedKeyBag: '1.2.840.113549.1.12.10.1.2',
  certBag: '1.2.840.113549.1.12.10.1.3',
  x509Certificate: '1.2.840.113549.1.9.22.1',
  friendlyName: '1.2.840.113549.1.9.20',
  localKeyId: '1.2.840.113549.1.9.21',
  pbes2: '1.2.840.113549.1.5.13',
  pbkdf2: '1.2.840.113549.1.5.12',
  hmacWithSha256: '1.2.840.113549.2.9',
  aes256Cbc: '2.16.840.1.101.3.4.1.42',
  sha256: '2.16.840.1.101.3.4.2.1'
}

// --- Encodage DER minimal -----------------------------------------------------------------

function length(n) {
  if (n < 0x80) return Buffer.from([n])
  const bytes = []
  for (let v = n; v > 0; v = Math.floor(v / 256)) bytes.unshift(v & 0xff)
  return Buffer.from([0x80 | bytes.length, ...bytes])
}

const tlv = (tag, ...parts) => {
  const body = Buffer.concat(parts)
  return Buffer.concat([Buffer.from([tag]), length(body.length), body])
}
const seq = (...parts) => tlv(0x30, ...parts)
const set = (...parts) => tlv(0x31, ...parts)
const octets = (bytes) => tlv(0x04, bytes)
const explicit = (n, ...parts) => tlv(0xa0 + n, ...parts)
const NULL = Buffer.from([0x05, 0x00])

function integer(n) {
  let hex = n.toString(16)
  if (hex.length % 2) hex = `0${hex}`
  let bytes = Buffer.from(hex, 'hex')
  if (bytes[0] & 0x80) bytes = Buffer.concat([Buffer.from([0]), bytes])
  return tlv(0x02, bytes)
}

function oid(text) {
  const [first, second, ...rest] = text.split('.').map(Number)
  const bytes = [first * 40 + second]
  for (const part of rest) {
    const chunk = [part & 0x7f]
    for (let v = part >>> 7; v > 0; v >>>= 7) chunk.unshift((v & 0x7f) | 0x80)
    bytes.push(...chunk)
  }
  return tlv(0x06, Buffer.from(bytes))
}

/** Chaîne BMPString (UTF-16 big-endian). */
const bmpBytes = (text) => Buffer.from(text, 'utf16le').swap16()
const bmpString = (text) => tlv(0x1e, bmpBytes(text))

// --- Dérivation de clé PKCS#12 (RFC 7292, annexe B.2) ---------------------------------------

/** Taille du condensé (u) et du bloc (v) de chaque fonction de hachage, en octets. */
const HASH_SIZES = { sha1: [20, 64], sha224: [28, 64], sha256: [32, 64], sha384: [48, 128], sha512: [64, 128] }

/** Mot de passe d'une dérivation PKCS#12 : BMPString terminée par deux octets nuls. */
const kdfPassword = (password) => Buffer.concat([bmpBytes(password), Buffer.alloc(2)])

/**
 * Dérivation PKCS#12 : `id` 1 (clé), 2 (vecteur d'initialisation) ou 3 (clé de MAC). `password` :
 * texte, ou octets déjà mis en forme (variante sans terminateur d'un mot de passe vide).
 */
function pkcs12Kdf(password, salt, id, iterations, size, hash = 'sha256') {
  const [u, v] = HASH_SIZES[hash]
  const pass = Buffer.isBuffer(password) ? password : kdfPassword(password)
  const fill = (bytes) => {
    if (!bytes.length) return Buffer.alloc(0)
    const out = Buffer.alloc(v * Math.ceil(bytes.length / v))
    for (let i = 0; i < out.length; i++) out[i] = bytes[i % bytes.length]
    return out
  }
  const D = Buffer.alloc(v, id)
  const I = Buffer.concat([fill(salt), fill(pass)])
  const result = []
  for (let produced = 0; produced < size; produced += u) {
    let A = createHash(hash).update(D).update(I).digest()
    for (let i = 1; i < iterations; i++) A = createHash(hash).update(A).digest()
    result.push(A)
    const B = fill(A)
    // I_j = (I_j + B + 1) mod 2^(v·8), pour chaque bloc de v octets.
    for (let j = 0; j < I.length; j += v) {
      let carry = 1
      for (let k = v - 1; k >= 0; k--) {
        const sum = I[j + k] + B[k] + carry
        I[j + k] = sum & 0xff
        carry = sum >> 8
      }
    }
  }
  return Buffer.concat(result).subarray(0, size)
}

// --- Construction ------------------------------------------------------------------------------

const algorithm = (id, params) => seq(oid(id), params)

/** Clé privée PKCS#8 chiffrée (EncryptedPrivateKeyInfo, PBES2 / PBKDF2-SHA256 / AES-256-CBC). */
function encryptKey(pkcs8, password) {
  const salt = randomBytes(16)
  const iv = randomBytes(16)
  const key = pbkdf2Sync(Buffer.from(password, 'utf8'), salt, ITERATIONS, 32, 'sha256')
  const cipher = createCipheriv('aes-256-cbc', key, iv)
  const encrypted = Buffer.concat([cipher.update(pkcs8), cipher.final()])
  const params = seq(
    algorithm(OID.pbkdf2, seq(octets(salt), integer(ITERATIONS), algorithm(OID.hmacWithSha256, NULL))),
    algorithm(OID.aes256Cbc, octets(iv))
  )
  return seq(algorithm(OID.pbes2, params), octets(encrypted))
}

const attributes = (friendlyName, localKeyId) =>
  set(
    ...(friendlyName ? [seq(oid(OID.friendlyName), set(bmpString(friendlyName)))] : []),
    ...(localKeyId ? [seq(oid(OID.localKeyId), set(octets(localKeyId)))] : [])
  )

const dataContent = (bytes) => seq(oid(OID.data), explicit(0, octets(bytes)))

/**
 * Fichier PKCS#12.
 *  - certificate : certificat (DER) associé à la clé
 *  - chain : certificats des autorités (DER), de l'émetteur à la racine
 *  - privateKey : clé privée PEM
 *  - password : mot de passe (peut être vide)
 *  - friendlyName : nom affiché à l'import
 */
export function createPkcs12({ certificate, chain = [], privateKey, password = '', friendlyName }) {
  const localKeyId = createHash('sha1').update(certificate).digest()
  const certBag = (der, own) =>
    seq(
      oid(OID.certBag),
      explicit(0, seq(oid(OID.x509Certificate), explicit(0, octets(der)))),
      ...(own ? [attributes(friendlyName, localKeyId)] : [])
    )
  const certs = seq(certBag(certificate, true), ...chain.map((der) => certBag(der, false)))
  const pkcs8 = createPrivateKey(privateKey).export({ type: 'pkcs8', format: 'der' })
  const keys = seq(
    seq(oid(OID.pkcs8ShroudedKeyBag), explicit(0, encryptKey(pkcs8, password)), attributes(friendlyName, localKeyId))
  )
  const authSafe = seq(dataContent(certs), dataContent(keys))

  const macSalt = randomBytes(16)
  const macKey = pkcs12Kdf(password, macSalt, 3, ITERATIONS, 32)
  const mac = createHmac('sha256', macKey).update(authSafe).digest()
  const macData = seq(seq(algorithm(OID.sha256, NULL), octets(mac)), octets(macSalt), integer(ITERATIONS))

  return seq(integer(3), dataContent(authSafe), macData)
}

// --- Lecture : décodage DER / BER ---------------------------------------------------------------

const p12Error = (key, params) => new Error(t(`ca.errors.p12.${key}`, params))

/**
 * Élément ASN.1 : { tag, children (construit) ou value (primitif), end, raw (octets de l'élément) }. Les longueurs indéfinies
 * (BER, fichiers de Java ou de certains outils Windows) sont acceptées.
 */
function decode(buf, offset = 0, depth = 0) {
  if (depth > 32 || offset + 2 > buf.length) throw p12Error('invalid')
  const tag = buf[offset]
  if ((tag & 0x1f) === 0x1f) throw p12Error('invalid')
  const constructed = (tag & 0x20) !== 0
  let i = offset + 1
  let length = buf[i++]
  const indefinite = length === 0x80
  if (indefinite && !constructed) throw p12Error('invalid')
  if (!indefinite && length & 0x80) {
    const n = length & 0x7f
    if (n > 4 || i + n > buf.length) throw p12Error('invalid')
    length = 0
    for (let k = 0; k < n; k++) length = length * 256 + buf[i++]
  }
  let end = indefinite ? null : i + length
  if (end !== null && end > buf.length) throw p12Error('invalid')
  const element = { tag }
  if (constructed) {
    element.children = []
    let p = i
    while (indefinite ? !(buf[p] === 0 && buf[p + 1] === 0) : p < end) {
      if (p >= buf.length) throw p12Error('invalid')
      const child = decode(buf, p, depth + 1)
      element.children.push(child)
      p = child.end
    }
    if (indefinite) end = p + 2
  } else {
    element.value = buf.subarray(i, end)
  }
  element.end = end
  element.raw = buf.subarray(offset, end)
  return element
}

const child = (el, n) => {
  const c = el?.children?.[n]
  if (!c) throw p12Error('invalid')
  return c
}

/** Contenu d'une chaîne d'octets, éventuellement découpée (forme construite BER). */
const octetsOf = (el) => (el.children ? Buffer.concat(el.children.map(octetsOf)) : el.value)

function oidOf(el) {
  if (el.tag !== 0x06) throw p12Error('invalid')
  const bytes = el.value
  const parts = [Math.floor(bytes[0] / 40), bytes[0] % 40]
  let value = 0
  for (let i = 1; i < bytes.length; i++) {
    value = value * 128 + (bytes[i] & 0x7f)
    if (!(bytes[i] & 0x80)) {
      parts.push(value)
      value = 0
    }
  }
  return parts.join('.')
}

const intOf = (el) => {
  if (el.tag !== 0x02 || el.value.length > 6) throw p12Error('invalid')
  return el.value.reduce((n, b) => n * 256 + b, 0)
}

/** Identifiant d'algorithme : { oid, params }. */
const algorithmOf = (el) => ({ oid: oidOf(child(el, 0)), params: el.children[1] ?? null })

// --- Lecture : déchiffrement ---------------------------------------------------------------------

const DIGESTS = {
  '1.3.14.3.2.26': 'sha1',
  '2.16.840.1.101.3.4.2.4': 'sha224',
  '2.16.840.1.101.3.4.2.1': 'sha256',
  '2.16.840.1.101.3.4.2.2': 'sha384',
  '2.16.840.1.101.3.4.2.3': 'sha512'
}

const HMACS = {
  '1.2.840.113549.2.7': 'sha1',
  '1.2.840.113549.2.8': 'sha224',
  '1.2.840.113549.2.9': 'sha256',
  '1.2.840.113549.2.10': 'sha384',
  '1.2.840.113549.2.11': 'sha512'
}

/** Chiffrements de PBES2 : nom Node et taille de clé. */
const PBES2_CIPHERS = {
  '2.16.840.1.101.3.4.1.2': ['aes-128-cbc', 16],
  '2.16.840.1.101.3.4.1.22': ['aes-192-cbc', 24],
  '2.16.840.1.101.3.4.1.42': ['aes-256-cbc', 32],
  '1.2.840.113549.3.7': ['des-ede3-cbc', 24]
}

/** Schémas PBE PKCS#12 (dérivation SHA-1) : chiffrement, taille de clé, taille de bloc. */
const PKCS12_PBE = {
  '1.2.840.113549.1.12.1.3': ['des-ede3-cbc', 24, 8],
  '1.2.840.113549.1.12.1.4': ['des-ede-cbc', 16, 8],
  '1.2.840.113549.1.12.1.5': ['rc2', 16, 8],
  '1.2.840.113549.1.12.1.6': ['rc2', 5, 8]
}

const PBES2 = '1.2.840.113549.1.5.13'
const PBKDF2 = '1.2.840.113549.1.5.12'
const MAX_ITERATIONS = 10_000_000

function decipher(name, key, iv, data) {
  try {
    if (name === 'rc2') return rc2CbcDecrypt(key, iv, data)
    const d = createDecipheriv(name, key, iv)
    return Buffer.concat([d.update(data), d.final()])
  } catch {
    // Bourrage faux : mot de passe incorrect (fichier sans MAC) ou données altérées.
    throw p12Error('wrongPassword')
  }
}

/** Données chiffrées par mot de passe (PBES2 ou PBE PKCS#12). `kdfPass` : mot de passe PKCS#12 mis en forme. */
function decrypt(algorithm, data, password, kdfPass) {
  if (algorithm.oid === PBES2) {
    const kdf = algorithmOf(child(algorithm.params, 0))
    const scheme = algorithmOf(child(algorithm.params, 1))
    if (kdf.oid !== PBKDF2) throw p12Error('unsupported', { algorithm: kdf.oid })
    const cipher = PBES2_CIPHERS[scheme.oid]
    if (!cipher) throw p12Error('unsupported', { algorithm: scheme.oid })
    const salt = octetsOf(child(kdf.params, 0))
    const iterations = intOf(child(kdf.params, 1))
    if (iterations > MAX_ITERATIONS) throw p12Error('invalid')
    // Paramètres facultatifs : longueur de clé (entier), puis fonction pseudo-aléatoire (HMAC-SHA-1 par défaut).
    const prfEl = kdf.params.children.slice(2).find((c) => c.tag === 0x30)
    const prf = prfEl ? HMACS[algorithmOf(prfEl).oid] : 'sha1'
    if (!prf) throw p12Error('unsupported', { algorithm: algorithmOf(prfEl).oid })
    const key = pbkdf2Sync(Buffer.from(password, 'utf8'), salt, iterations, cipher[1], prf)
    return decipher(cipher[0], key, octetsOf(scheme.params), data)
  }
  const pbe = PKCS12_PBE[algorithm.oid]
  if (!pbe) throw p12Error('unsupported', { algorithm: algorithm.oid })
  const salt = octetsOf(child(algorithm.params, 0))
  const iterations = intOf(child(algorithm.params, 1))
  if (iterations > MAX_ITERATIONS) throw p12Error('invalid')
  const key = pkcs12Kdf(kdfPass, salt, 1, iterations, pbe[1], 'sha1')
  const iv = pkcs12Kdf(kdfPass, salt, 2, iterations, pbe[2], 'sha1')
  return decipher(pbe[0], key, iv, data)
}

// --- Lecture : structure ------------------------------------------------------------------------

const OID_ENCRYPTED_DATA = '1.2.840.113549.1.7.6'
const OID_ENVELOPED_DATA = '1.2.840.113549.1.7.3'
const OID_KEY_BAG = '1.2.840.113549.1.12.10.1.1'
const OID_SAFE_CONTENTS_BAG = '1.2.840.113549.1.12.10.1.6'
const OID_PBMAC1 = '1.2.840.113549.1.5.14'

/** Contenu (octets) d'un ContentInfo « data » : SEQUENCE { type, [0] { OCTET STRING } }. */
function dataOf(contentInfo) {
  if (oidOf(child(contentInfo, 0)) !== OID.data) throw p12Error('invalid')
  return octetsOf(child(child(contentInfo, 1), 0))
}

/** Attributs d'un sac : identifiant local de clé et nom. */
function bagAttributes(bag) {
  const out = {}
  const attrs = bag.children[2]
  for (const attr of attrs?.children ?? []) {
    const type = oidOf(child(attr, 0))
    const value = child(attr, 1).children?.[0]
    if (!value) continue
    if (type === OID.localKeyId) out.localKeyId = octetsOf(value).toString('hex')
    if (type === OID.friendlyName && value.tag === 0x1e)
      out.friendlyName = Buffer.from(value.value).swap16().toString('utf16le')
  }
  return out
}

/** Sacs d'un SafeContents : clés (PKCS#8 DER) et certificats (DER) ajoutés à `out`. */
function readBags(buffer, password, kdfPass, out, depth = 0) {
  if (depth > 4) throw p12Error('invalid')
  for (const bag of decode(buffer).children ?? []) {
    const type = oidOf(child(bag, 0))
    const value = child(child(bag, 1), 0)
    const attributes = bagAttributes(bag)
    if (type === OID.pkcs8ShroudedKeyBag) {
      const algorithm = algorithmOf(child(value, 0))
      out.keys.push({ der: decrypt(algorithm, octetsOf(child(value, 1)), password, kdfPass), ...attributes })
    } else if (type === OID_KEY_BAG) {
      out.keys.push({ der: value.raw, ...attributes })
    } else if (type === OID.certBag) {
      if (oidOf(child(value, 0)) !== OID.x509Certificate) continue
      out.certificates.push({ der: octetsOf(child(child(value, 1), 0)), ...attributes })
    } else if (type === OID_SAFE_CONTENTS_BAG) {
      readBags(value.raw, password, kdfPass, out, depth + 1)
    }
    // Autres sacs (CRL, secrets) : ignorés.
  }
}

/**
 * Lit un fichier PKCS#12 : { keys: [{ der (PKCS#8), localKeyId?, friendlyName? }],
 * certificates: [{ der, localKeyId?, friendlyName? }] }. L'intégrité (MAC) est vérifiée d'abord :
 * un mot de passe faux est signalé comme tel. Un mot de passe vide accepte les deux conventions
 * (BMPString vide avec ou sans terminateur).
 */
export function readPkcs12(data, password = '') {
  const pfx = decode(Buffer.from(data))
  if (pfx.tag !== 0x30 || intOf(child(pfx, 0)) !== 3) throw p12Error('invalid')
  const authSafeInfo = child(pfx, 1)
  const contentType = oidOf(child(authSafeInfo, 0))
  // Intégrité par signature (mode « clé publique ») : non prise en charge.
  if (contentType !== OID.data) throw p12Error('unsupported', { algorithm: contentType })
  const authSafe = dataOf(authSafeInfo)

  const candidates = password ? [kdfPassword(password)] : [kdfPassword(''), Buffer.alloc(0)]
  let kdfPass = candidates[0]
  const macData = pfx.children[2]
  if (macData) {
    const digestInfo = child(macData, 0)
    const algorithm = algorithmOf(child(digestInfo, 0))
    if (algorithm.oid === OID_PBMAC1) throw p12Error('unsupported', { algorithm: 'PBMAC1' })
    const hash = DIGESTS[algorithm.oid]
    if (!hash) throw p12Error('unsupported', { algorithm: algorithm.oid })
    const expected = octetsOf(child(digestInfo, 1))
    const salt = octetsOf(child(macData, 1))
    const iterations = macData.children[2] ? intOf(macData.children[2]) : 1
    if (iterations > MAX_ITERATIONS) throw p12Error('invalid')
    kdfPass = candidates.find((pass) => {
      const key = pkcs12Kdf(pass, salt, 3, iterations, HASH_SIZES[hash][0], hash)
      const mac = createHmac(hash, key).update(authSafe).digest()
      return mac.length === expected.length && timingSafeEqual(mac, expected)
    })
    if (!kdfPass) throw p12Error('wrongPassword')
  }

  const out = { keys: [], certificates: [] }
  for (const info of decode(authSafe).children ?? []) {
    const type = oidOf(child(info, 0))
    if (type === OID.data) {
      readBags(dataOf(info), password, kdfPass, out)
    } else if (type === OID_ENCRYPTED_DATA) {
      // [0] { EncryptedData { version, EncryptedContentInfo { type, algorithme, [0] contenu } } }
      const contentInfo = child(child(child(info, 1), 0), 1)
      const content = contentInfo.children[2]
      if (!content) continue
      readBags(
        decrypt(algorithmOf(child(contentInfo, 1)), octetsOf(content), password, kdfPass),
        password,
        kdfPass,
        out
      )
    } else if (type === OID_ENVELOPED_DATA) {
      throw p12Error('enveloped')
    }
  }
  return out
}
