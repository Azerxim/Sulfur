/**
 * Conversion entre les valeurs des variables (voir shared/types.js) et les valeurs S7CommPlus
 * transmises : type de valeur de chaque type API, chaînes en tableaux d'octets ou de mots,
 * dates en jours depuis 1990, heures en millisecondes depuis minuit.
 */
import { SOFT_DATATYPE } from './protocol/ids.js'
import {
  DEFAULT_STRING_LENGTH,
  daysToDate,
  dateToDays,
  exactInteger,
  msToTod,
  todToMs,
  toBoolean
} from '../../shared/plus/types.js'
import { t } from '../../shared/i18n'

/** Type de valeur transmis pour chaque type API. */
const WIRE = {
  Bool: 'Bool',
  Byte: 'Byte',
  Word: 'Word',
  DWord: 'DWord',
  LWord: 'LWord',
  SInt: 'SInt',
  Int: 'Int',
  DInt: 'DInt',
  LInt: 'LInt',
  USInt: 'USInt',
  UInt: 'UInt',
  UDInt: 'UDInt',
  ULInt: 'ULInt',
  Real: 'Real',
  LReal: 'LReal',
  Char: 'USInt',
  WChar: 'UInt',
  String: 'USInt',
  WString: 'UInt',
  Time: 'DInt',
  LTime: 'Timespan',
  Date: 'UInt',
  TimeOfDay: 'UDInt'
}

/** Type logiciel (informations de type) de chaque type API, et inversement. */
export const SOFT_TYPE = {
  Bool: SOFT_DATATYPE.Bool,
  Byte: SOFT_DATATYPE.Byte,
  Word: SOFT_DATATYPE.Word,
  DWord: SOFT_DATATYPE.DWord,
  LWord: SOFT_DATATYPE.LWord,
  SInt: SOFT_DATATYPE.SInt,
  Int: SOFT_DATATYPE.Int,
  DInt: SOFT_DATATYPE.DInt,
  LInt: SOFT_DATATYPE.LInt,
  USInt: SOFT_DATATYPE.USInt,
  UInt: SOFT_DATATYPE.UInt,
  UDInt: SOFT_DATATYPE.UDInt,
  ULInt: SOFT_DATATYPE.ULInt,
  Real: SOFT_DATATYPE.Real,
  LReal: SOFT_DATATYPE.LReal,
  Char: SOFT_DATATYPE.Char,
  WChar: SOFT_DATATYPE.WChar,
  String: SOFT_DATATYPE.String,
  WString: SOFT_DATATYPE.WString,
  Time: SOFT_DATATYPE.Time,
  LTime: SOFT_DATATYPE.LTime,
  Date: SOFT_DATATYPE.Date,
  TimeOfDay: SOFT_DATATYPE.TimeOfDay
}
const BY_SOFT_TYPE = Object.fromEntries(Object.entries(SOFT_TYPE).map(([name, code]) => [code, name]))
BY_SOFT_TYPE[SOFT_DATATYPE.BBool] = 'Bool'

/** Type API d'un type logiciel, ou null s'il n'est pas pris en charge. */
export const typeOfSoftType = (soft) => BY_SOFT_TYPE[soft] ?? null

/** Nom affiché d'un type logiciel (y compris les types non pris en charge). */
export const softTypeName = (soft) =>
  typeOfSoftType(soft) ??
  Object.entries(SOFT_DATATYPE).find(([, code]) => code === soft)?.[0] ??
  `0x${soft.toString(16).padStart(2, '0')}`

export const wireType = (dataType) => WIRE[dataType]

const big = (v) => (typeof v === 'bigint' ? v : BigInt(v))

/** Élément transmis d'une valeur simple. */
function toElement(dataType, value) {
  switch (dataType) {
    case 'Bool':
      return toBoolean(value)
    case 'LWord':
    case 'LInt':
    case 'ULInt':
    case 'LTime':
      return big(value)
    case 'Real':
    case 'LReal':
      return Number(value)
    case 'Char':
      return (String(value).codePointAt(0) ?? 0) & 0xff
    case 'WChar':
      return (String(value).codePointAt(0) ?? 0) & 0xffff
    case 'Date':
      return dateToDays(value) ?? 0
    case 'TimeOfDay':
      return todToMs(value) ?? 0
    default:
      return Number(value)
  }
}

function fromElement(dataType, v) {
  switch (dataType) {
    case 'Bool':
      return !!v
    case 'LWord':
    case 'LInt':
    case 'ULInt':
    case 'LTime':
      return exactInteger(big(v))
    case 'Char':
    case 'WChar':
      return v ? String.fromCodePoint(v) : ''
    case 'Date':
      return daysToDate(v)
    case 'TimeOfDay':
      return msToTod(v)
    default:
      return typeof v === 'bigint' ? exactInteger(v) : v
  }
}

/**
 * Valeur transmise (PValue) d'une variable. `count` : nombre d'éléments d'un tableau ;
 * `length` : longueur maximale d'une chaîne.
 */
export function toWire(dataType, value, { count = 0, length } = {}) {
  const type = WIRE[dataType]
  if (!type) throw new Error(t('s7.plus.errors.unknownType', { type: dataType }))
  if (dataType === 'String') {
    const max = Math.min(254, Number(length) || DEFAULT_STRING_LENGTH)
    const bytes = Buffer.from(String(value ?? ''), 'latin1').subarray(0, max)
    return { type, array: true, value: [max, bytes.length, ...bytes, ...new Array(max - bytes.length).fill(0)] }
  }
  if (dataType === 'WString') {
    const max = Number(length) || DEFAULT_STRING_LENGTH
    const units = [...String(value ?? '')].slice(0, max).map((c) => c.codePointAt(0) & 0xffff)
    return { type, array: true, value: [max, units.length, ...units] }
  }
  if (count > 0) {
    const list = Array.isArray(value) ? value : []
    const elements = Array.from({ length: count }, (_, i) => toElement(dataType, list[i] ?? 0))
    // Les tableaux de booléens sont transmis par multiples de 8 éléments.
    if (dataType === 'Bool') while (elements.length % 8) elements.push(false)
    return { type, array: true, value: elements }
  }
  return { type, value: toElement(dataType, value) }
}

/** Valeur d'une variable depuis la valeur transmise ; lève une erreur traduite si le type ne correspond pas. */
export function fromWire(dataType, pv, { count = 0 } = {}) {
  const type = WIRE[dataType]
  const mismatch = () =>
    new Error(t('s7.plus.errors.unexpectedValue', { expected: dataType, received: describeWire(pv) }))
  if (!pv || pv.type !== type) throw mismatch()
  if (dataType === 'String' || dataType === 'WString') {
    if (!pv.array) throw mismatch()
    const [, current = 0, ...chars] = pv.value
    const used = chars.slice(0, current)
    return dataType === 'String' ? Buffer.from(used).toString('latin1') : String.fromCodePoint(...used)
  }
  if (count > 0 || pv.array) {
    if (!pv.array) throw mismatch()
    const list = pv.value.map((v) => fromElement(dataType, v))
    return count > 0 ? list.slice(0, count) : list
  }
  return fromElement(dataType, pv.value)
}

/** Description courte d'une valeur reçue (messages d'erreur, valeurs non converties). */
export function describeWire(pv) {
  if (!pv) return '—'
  if (pv.type === 'Struct') return `Struct 0x${pv.id.toString(16)}`
  return pv.array || pv.addressArray ? `Array of ${pv.type}` : pv.type
}

/** Valeur affichable d'une valeur transmise dont le type API est inconnu (lecture par chaîne d'accès). */
export function plainValue(pv) {
  if (!pv) return null
  const conv = (v) => (typeof v === 'bigint' ? exactInteger(v) : Buffer.isBuffer(v) ? [...v] : v)
  if (pv.type === 'Struct')
    return pv.packed ? [...pv.packed.bytes] : Object.fromEntries(pv.elements.map(([k, v]) => [k, plainValue(v)]))
  if (pv.sparse) return Object.fromEntries(pv.value.map(([k, v]) => [k, conv(v)]))
  if (pv.array || pv.addressArray) return pv.value.map(conv)
  return conv(pv.value)
}
