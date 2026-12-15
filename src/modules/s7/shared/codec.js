import { stringLength, typeSize } from './address'
import { dateToDays, daysToDate, exactInteger, msToTod, todToMs } from './plus/types'
import { t } from './i18n'

/**
 * Encodage / décodage des valeurs S7 (big-endian), sur des tableaux d'octets : disposition d'un bloc
 * de données standard, partagée par S7comm et S7CommPlus.
 * Fonctionne côté process principal et côté interface (DataView, sans Buffer).
 *
 * Représentation des valeurs (celle de S7CommPlus) : nombres ; entiers 64 bits en nombre s'il est
 * exact, en texte sinon ; Date « AAAA-MM-JJ » ; TimeOfDay « hh:mm:ss.mmm » ; Time en ms ; LTime en
 * ns ; textes pour Char, WChar, String et WString ; tableau : liste de valeurs.
 */

const INT_RANGES = {
  Byte: [0, 0xff],
  USInt: [0, 0xff],
  SInt: [-0x80, 0x7f],
  Word: [0, 0xffff],
  UInt: [0, 0xffff],
  Int: [-0x8000, 0x7fff],
  DWord: [0, 0xffffffff],
  UDInt: [0, 0xffffffff],
  DInt: [-0x80000000, 0x7fffffff],
  Time: [-0x80000000, 0x7fffffff]
}

/** Entiers 64 bits : bornes (BigInt). */
const BIG_RANGES = {
  LWord: [0n, 2n ** 64n - 1n],
  ULInt: [0n, 2n ** 64n - 1n],
  LInt: [-(2n ** 63n), 2n ** 63n - 1n],
  LTime: [-(2n ** 63n), 2n ** 63n - 1n]
}

/** Types représentés par du texte (ni tracés ni simulés). */
const TEXT_TYPES = ['Char', 'WChar', 'String', 'WString', 'Date', 'TimeOfDay']

export function toBoolean(value) {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  return ['true', '1', 'on', 'yes', 'oui', 'vrai'].includes(String(value).trim().toLowerCase())
}

/** Valeur numérique bornée au type (entiers arrondis). */
export function toNumber(value, dataType) {
  if (typeof value === 'boolean') return value ? 1 : 0
  const text = String(value).trim().replace(',', '.')
  const n = /^0x[0-9a-f]+$/i.test(text) ? parseInt(text, 16) : Number(text)
  if (text === '' || !Number.isFinite(n)) throw new Error(t('errors.invalidNumber', { value }))
  const range = INT_RANGES[dataType]
  if (!range) return n
  return Math.min(range[1], Math.max(range[0], Math.round(n)))
}

/** Entier 64 bits borné au type (BigInt) : nombre arrondi, texte décimal ou hexadécimal. */
export function toBigInt(value, dataType) {
  const [min, max] = BIG_RANGES[dataType]
  let big
  if (typeof value === 'bigint') big = value
  else if (typeof value === 'boolean') big = value ? 1n : 0n
  else if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(t('errors.invalidNumber', { value }))
    big = BigInt(Math.round(value))
  } else {
    const text = String(value ?? '')
      .trim()
      .replace(/_/g, '')
    if (!/^[-+]?(\d+|0x[0-9a-f]+)$/i.test(text)) throw new Error(t('errors.invalidNumber', { value }))
    const negative = text.startsWith('-')
    big = BigInt(text.replace(/^[-+]/, '')) * (negative ? -1n : 1n)
  }
  return big < min ? min : big > max ? max : big
}

/** Code d'un caractère (premier caractère du texte) borné au type (Char : 8 bits, WChar : 16 bits). */
function charCode(value, max) {
  const code = String(value ?? '').charCodeAt(0)
  return Number.isFinite(code) && code <= max ? code : 0x3f
}

/** Valeur → octets (`length` : longueur maximale d'une chaîne). Un booléen occupe un octet (0 / 1). */
export function encodeValue(value, dataType, length) {
  const size = typeSize(dataType, length)
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  switch (dataType) {
    case 'Bool':
      bytes[0] = toBoolean(value) ? 1 : 0
      break
    case 'Char':
      bytes[0] = charCode(value, 0xff)
      break
    case 'WChar':
      view.setUint16(0, charCode(value, 0xffff))
      break
    case 'String': {
      const max = stringLength(length)
      const text = String(value ?? '').slice(0, max)
      bytes[0] = max
      bytes[1] = text.length
      for (let i = 0; i < text.length; i++) bytes[2 + i] = charCode(text[i], 0xff)
      break
    }
    case 'WString': {
      const max = stringLength(length, 'WString')
      const text = String(value ?? '').slice(0, max)
      view.setUint16(0, max)
      view.setUint16(2, text.length)
      for (let i = 0; i < text.length; i++) view.setUint16(4 + 2 * i, text.charCodeAt(i))
      break
    }
    case 'Byte':
    case 'USInt':
      view.setUint8(0, toNumber(value, dataType))
      break
    case 'SInt':
      view.setInt8(0, toNumber(value, dataType))
      break
    case 'Word':
    case 'UInt':
      view.setUint16(0, toNumber(value, dataType))
      break
    case 'Int':
      view.setInt16(0, toNumber(value, dataType))
      break
    case 'DWord':
    case 'UDInt':
      view.setUint32(0, toNumber(value, dataType))
      break
    case 'DInt':
    case 'Time':
      view.setInt32(0, toNumber(value, dataType))
      break
    case 'Real':
      view.setFloat32(0, toNumber(value, dataType))
      break
    case 'LReal':
      view.setFloat64(0, toNumber(value, dataType))
      break
    case 'LWord':
    case 'ULInt':
      view.setBigUint64(0, toBigInt(value, dataType))
      break
    case 'LInt':
    case 'LTime':
      view.setBigInt64(0, toBigInt(value, dataType))
      break
    case 'Date':
      view.setUint16(0, dateToDays(String(value ?? '')) ?? 0)
      break
    case 'TimeOfDay':
      view.setUint32(0, todToMs(String(value ?? '')) ?? 0)
      break
  }
  return bytes
}

/** Octets → valeur. Pour un booléen, `bit` désigne le bit lu dans le premier octet. */
export function decodeValue(input, dataType, { bit = 0, length } = {}) {
  const bytes = input instanceof Uint8Array ? input : Uint8Array.from(input)
  const size = dataType === 'String' ? 2 : dataType === 'WString' ? 4 : typeSize(dataType, length)
  if (bytes.length < size) throw new Error(t('s7.errors.shortData', { type: dataType, count: size }))
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  switch (dataType) {
    case 'Bool':
      return ((bytes[0] >> bit) & 1) === 1
    case 'Char':
      return String.fromCharCode(bytes[0])
    case 'WChar':
      return String.fromCharCode(view.getUint16(0))
    case 'String': {
      const count = Math.min(bytes[1], bytes[0] || bytes[1], bytes.length - 2)
      return String.fromCharCode(...bytes.subarray(2, 2 + count))
    }
    case 'WString': {
      const max = view.getUint16(0)
      const count = Math.min(view.getUint16(2), max || view.getUint16(2), Math.floor((bytes.length - 4) / 2))
      let text = ''
      for (let i = 0; i < count; i++) text += String.fromCharCode(view.getUint16(4 + 2 * i))
      return text
    }
    case 'Byte':
    case 'USInt':
      return view.getUint8(0)
    case 'SInt':
      return view.getInt8(0)
    case 'Word':
    case 'UInt':
      return view.getUint16(0)
    case 'Int':
      return view.getInt16(0)
    case 'DWord':
    case 'UDInt':
      return view.getUint32(0)
    case 'DInt':
    case 'Time':
      return view.getInt32(0)
    case 'Real':
      return view.getFloat32(0)
    case 'LReal':
      return view.getFloat64(0)
    case 'LWord':
    case 'ULInt':
      return exactInteger(view.getBigUint64(0))
    case 'LInt':
    case 'LTime':
      return exactInteger(view.getBigInt64(0))
    case 'Date':
      return daysToDate(view.getUint16(0))
    case 'TimeOfDay':
      return msToTod(view.getUint32(0))
  }
  throw new Error(t('s7.errors.unknownType', { type: dataType }))
}

/** Type numérique (courbes, générateurs de valeurs). */
export const isNumericType = (dataType) => !TEXT_TYPES.includes(dataType)

/** Valeur par défaut d'un type. */
export function defaultValue(dataType) {
  if (dataType === 'Bool') return false
  if (dataType === 'Date') return '1990-01-01'
  if (dataType === 'TimeOfDay') return '00:00:00.000'
  return isNumericType(dataType) ? 0 : ''
}

/** Valeur saisie (texte) convertie selon le type. */
export function parseInput(raw, dataType) {
  if (dataType === 'Bool') return toBoolean(raw)
  if (BIG_RANGES[dataType]) return exactInteger(toBigInt(raw, dataType))
  if (dataType === 'Date' || dataType === 'TimeOfDay') {
    const n = dataType === 'Date' ? dateToDays(String(raw ?? '')) : todToMs(String(raw ?? ''))
    if (n === null) throw new Error(t('s7.plus.errors.invalidValue', { value: String(raw), type: dataType }))
    return dataType === 'Date' ? daysToDate(n) : msToTod(n)
  }
  if (!isNumericType(dataType)) return String(raw ?? '')
  return toNumber(raw, dataType)
}

/**
 * Valeur d'un point (tableau compris) convertie selon le type : `count` éléments pour un tableau,
 * donnés en liste ou en texte séparé par des virgules ; éléments manquants : valeur par défaut.
 */
export function parseValue(raw, dataType, count = 0) {
  if (!count) return parseInput(raw, dataType)
  const items = Array.isArray(raw)
    ? raw
    : String(raw ?? '')
        .split(/[;,]/)
        .map((s) => s.trim())
        .filter((s, i, all) => s !== '' || i < all.length - 1)
  return Array.from({ length: count }, (_, i) =>
    items[i] === undefined || items[i] === '' ? defaultValue(dataType) : parseInput(items[i], dataType)
  )
}

/**
 * Lit la valeur d'un point (adresse résolue, voir resolveAddress) dans la mémoire `mem` d'une zone
 * ou d'un bloc de données. Tableaux de booléens : bits consécutifs à partir du bit de l'adresse.
 */
export function readPoint(mem, address) {
  const { dataType, offset, bit, length, count } = address
  if (!count) {
    return decodeValue(mem.subarray(offset, offset + typeSize(dataType, length)), dataType, { bit: bit ?? 0, length })
  }
  if (dataType === 'Bool') {
    return Array.from({ length: count }, (_, i) => {
      const n = (bit ?? 0) + i
      return ((mem[offset + (n >> 3)] >> (n & 7)) & 1) === 1
    })
  }
  const size = typeSize(dataType, length)
  return Array.from({ length: count }, (_, i) =>
    decodeValue(mem.subarray(offset + i * size, offset + (i + 1) * size), dataType, { length })
  )
}

/** Écrit la valeur d'un point (tableau compris) dans la mémoire `mem` (Uint8Array). */
export function writePointValue(mem, address, value) {
  const { dataType, offset, bit, length, count } = address
  const setBit = (n, on) => {
    const index = offset + (n >> 3)
    if (on) mem[index] |= 1 << (n & 7)
    else mem[index] &= ~(1 << (n & 7))
  }
  if (dataType === 'Bool') {
    if (!count) return setBit(bit ?? 0, toBoolean(value))
    const list = Array.isArray(value) ? value : []
    for (let i = 0; i < count; i++) setBit((bit ?? 0) + i, toBoolean(list[i] ?? false))
    return
  }
  const size = typeSize(dataType, length)
  const items = count ? (Array.isArray(value) ? value : []) : [value]
  for (let i = 0; i < (count || 1); i++) {
    mem.set(encodeValue(items[i] ?? defaultValue(dataType), dataType, length), offset + i * size)
  }
}
