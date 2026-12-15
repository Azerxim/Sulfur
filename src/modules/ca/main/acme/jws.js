/**
 * JSON Web Signature pour ACME (RFC 7515, RFC 8555 §6.2) : sérialisation JSON aplatie, clés
 * publiques JWK, empreintes RFC 7638. Algorithmes : ES256 / ES384 / ES512 (signature brute r‖s),
 * RS256, EdDSA (Ed25519), et HS256 pour le rattachement à un compte externe (EAB).
 */

import { createHash, createHmac, createPrivateKey, createPublicKey, sign, verify } from 'crypto'

export const b64url = (data) => Buffer.from(typeof data === 'string' ? data : data).toString('base64url')
export const fromB64url = (text) => Buffer.from(String(text ?? ''), 'base64url')
export const b64json = (value) => b64url(JSON.stringify(value))

/** Algorithme JWS d'une clé (KeyObject) : courbe → ES256 / ES384 / ES512, RSA → RS256, Ed25519 → EdDSA. */
export function jwsAlgorithm(key) {
  const type = key.asymmetricKeyType
  if (type === 'ec') {
    const alg = { prime256v1: 'ES256', secp384r1: 'ES384', secp521r1: 'ES512' }[key.asymmetricKeyDetails?.namedCurve]
    if (alg) return alg
  }
  if (type === 'rsa') return 'RS256'
  if (type === 'ed25519') return 'EdDSA'
  throw new Error(`Unsupported ACME key: ${type}`)
}

const HASHES = { ES256: 'sha256', ES384: 'sha384', ES512: 'sha512', RS256: 'sha256' }

/** Clé publique JWK (membres obligatoires seulement, RFC 7638) d'une clé privée ou publique. */
export function publicJwk(key) {
  const publicKey = key?.type === 'public' ? key : createPublicKey(key)
  const jwk = publicKey.export({ format: 'jwk' })
  if (jwk.kty === 'EC') return { crv: jwk.crv, kty: 'EC', x: jwk.x, y: jwk.y }
  if (jwk.kty === 'RSA') return { e: jwk.e, kty: 'RSA', n: jwk.n }
  if (jwk.kty === 'OKP') return { crv: jwk.crv, kty: 'OKP', x: jwk.x }
  throw new Error(`Unsupported JWK type: ${jwk.kty}`)
}

/** Empreinte d'une clé JWK (RFC 7638, SHA-256, base64url). */
export function jwkThumbprint(jwk) {
  const members = { EC: ['crv', 'kty', 'x', 'y'], RSA: ['e', 'kty', 'n'], OKP: ['crv', 'kty', 'x'] }[jwk.kty]
  if (!members) throw new Error(`Unsupported JWK type: ${jwk.kty}`)
  const canonical = `{${members.map((m) => `"${m}":${JSON.stringify(String(jwk[m] ?? ''))}`).join(',')}}`
  return createHash('sha256').update(canonical).digest('base64url')
}

/** Autorisation d'un défi : jeton + « . » + empreinte de la clé du compte (RFC 8555 §8.1). */
export const keyAuthorization = (token, jwk) => `${token}.${jwkThumbprint(jwk)}`

/** Valeur TXT d'un défi DNS-01 : SHA-256 de l'autorisation, en base64url. */
export const dnsTxtValue = (keyAuth) => createHash('sha256').update(keyAuth).digest('base64url')

/**
 * JWS signé par `key` (clé privée PEM ou KeyObject). `protectedHeader` : en-tête sans `alg`
 * (ajouté) ; `payload` : objet, ou '' (POST-as-GET).
 */
export function signJws(key, protectedHeader, payload) {
  const privateKey = typeof key === 'string' ? createPrivateKey(key) : key
  const alg = jwsAlgorithm(privateKey)
  const header = b64json({ alg, ...protectedHeader })
  const body = payload === '' ? '' : b64json(payload)
  const input = Buffer.from(`${header}.${body}`)
  const signature =
    alg === 'EdDSA'
      ? sign(null, input, privateKey)
      : sign(HASHES[alg], input, { key: privateKey, dsaEncoding: 'ieee-p1363' })
  return { protected: header, payload: body, signature: b64url(signature) }
}

/** JWS HS256 du rattachement à un compte externe (EAB, RFC 8555 §7.3.4). */
export function signEab({ kid, hmacKey, url, jwk }) {
  const header = b64json({ alg: 'HS256', kid, url })
  const body = b64json(jwk)
  const signature = createHmac('sha256', fromB64url(hmacKey)).update(`${header}.${body}`).digest()
  return { protected: header, payload: body, signature: b64url(signature) }
}

/** Erreur ACME : type `urn:ietf:params:acme:error:<type>`, code HTTP. */
export class AcmeProblem extends Error {
  constructor(type, detail, status = 400) {
    super(detail)
    this.type = type
    this.status = status
  }
}

/**
 * Lit et vérifie un JWS reçu (serveur ACME). `keyOf(kid)` : JWK d'un compte connu (ou null).
 * Retourne { header, payload (objet, ou null pour POST-as-GET), jwk, kid }.
 */
export function verifyJws(body, keyOf) {
  if (!body || typeof body !== 'object' || typeof body.protected !== 'string' || typeof body.signature !== 'string') {
    throw new AcmeProblem('malformed', 'Flattened JWS expected')
  }
  let header
  try {
    header = JSON.parse(fromB64url(body.protected).toString('utf8'))
  } catch {
    throw new AcmeProblem('malformed', 'Invalid JWS protected header')
  }
  const { alg, jwk: headerJwk, kid } = header
  if (!alg || alg === 'none' || alg.startsWith('HS'))
    throw new AcmeProblem('badSignatureAlgorithm', `Unsupported alg: ${alg}`)
  if (!!headerJwk === !!kid) throw new AcmeProblem('malformed', 'Exactly one of jwk and kid is required')
  const jwk = headerJwk ?? keyOf(kid)
  if (!jwk) throw new AcmeProblem('accountDoesNotExist', 'Unknown account', 400)
  let publicKey
  try {
    publicKey = createPublicKey({ key: jwk, format: 'jwk' })
  } catch {
    throw new AcmeProblem('badPublicKey', 'Invalid JWK')
  }
  let expected
  try {
    expected = jwsAlgorithm(publicKey)
  } catch {
    throw new AcmeProblem('badPublicKey', 'Unsupported key type')
  }
  if (expected !== alg) throw new AcmeProblem('badSignatureAlgorithm', `alg ${alg} does not match the key`)
  const input = Buffer.from(`${body.protected}.${body.payload ?? ''}`)
  const signature = fromB64url(body.signature)
  const ok =
    alg === 'EdDSA'
      ? verify(null, input, publicKey, signature)
      : verify(HASHES[alg], input, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature)
  if (!ok) throw new AcmeProblem('malformed', 'Invalid JWS signature')
  let payload = null
  if (body.payload) {
    try {
      payload = JSON.parse(fromB64url(body.payload).toString('utf8'))
    } catch {
      throw new AcmeProblem('malformed', 'Invalid JWS payload')
    }
  }
  return { header, payload, jwk: publicJwk(publicKey), kid: kid ?? null }
}
