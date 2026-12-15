/**
 * Types de données des variables S7-1200 / 1500 pris en charge, partagés par l'interface et le
 * process principal : saisie, valeurs par défaut, plages.
 *
 * Représentation des valeurs : nombres (entiers 64 bits : nombre si exact, texte sinon), booléens,
 * textes (Char, WChar, String, WString), Date « AAAA-MM-JJ », Time_Of_Day « hh:mm:ss.mmm »,
 * Time en millisecondes, LTime en nanosecondes. Un tableau est une liste de valeurs.
 */
import { t } from '../i18n'

const int = (bits, signed) =>
  signed
    ? { min: -(2n ** BigInt(bits - 1)), max: 2n ** BigInt(bits - 1) - 1n }
    : { min: 0n, max: 2n ** BigInt(bits) - 1n }

/** Types : `kind` (bool, int, float, char, string, date, tod), plage des entiers, longueur des chaînes. */
export const DATA_TYPES = {
  Bool: { kind: 'bool' },
  Byte: { kind: 'int', ...int(8, false) },
  Word: { kind: 'int', ...int(16, false) },
  DWord: { kind: 'int', ...int(32, false) },
  LWord: { kind: 'int', ...int(64, false) },
  SInt: { kind: 'int', ...int(8, true) },
  Int: { kind: 'int', ...int(16, true) },
  DInt: { kind: 'int', ...int(32, true) },
  LInt: { kind: 'int', ...int(64, true) },
  USInt: { kind: 'int', ...int(8, false) },
  UInt: { kind: 'int', ...int(16, false) },
  UDInt: { kind: 'int', ...int(32, false) },
  ULInt: { kind: 'int', ...int(64, false) },
  Real: { kind: 'float', single: true },
  LReal: { kind: 'float' },
  Char: { kind: 'char', max: 0xff },
  WChar: { kind: 'char', max: 0xffff },
  String: { kind: 'string', maxLength: 254 },
  WString: { kind: 'string', maxLength: 16382 },
  Time: { kind: 'int', ...int(32, true), unit: 'ms' },
  LTime: { kind: 'int', ...int(64, true), unit: 'ns' },
  Date: { kind: 'date' },
  TimeOfDay: { kind: 'tod' }
}

export const TYPE_NAMES = Object.keys(DATA_TYPES)

/** Longueur par défaut des chaînes et nombre maximal d'éléments d'un tableau simulé. */
export const DEFAULT_STRING_LENGTH = 32
export const MAX_ARRAY_COUNT = 1000

/** Types tracés et simulés (booléens compris, comme les autres modules). */
export const isNumericType = (dataType) => ['bool', 'int', 'float'].includes(DATA_TYPES[dataType]?.kind)

/** Types qui acceptent un tableau dans l'automate simulé (types élémentaires, hors chaînes). */
export const isArrayableType = (dataType) => !!DATA_TYPES[dataType] && DATA_TYPES[dataType].kind !== 'string'

const DATE_EPOCH = Date.UTC(1990, 0, 1)
const DAY = 86_400_000

export function defaultValue(dataType) {
  switch (DATA_TYPES[dataType]?.kind) {
    case 'bool':
      return false
    case 'string':
    case 'char':
      return ''
    case 'date':
      return '1990-01-01'
    case 'tod':
      return '00:00:00.000'
    default:
      return 0
  }
}

/** Entier exact : nombre s'il est représentable, texte sinon. */
export const exactInteger = (big) =>
  big >= BigInt(Number.MIN_SAFE_INTEGER) && big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : big.toString()

export const toBoolean = (raw) =>
  raw === true || raw === 1 || ['1', 'true', 'on', 'vrai', 'yes', 'oui'].includes(String(raw).trim().toLowerCase())

/** Nombre de jours d'une date S7 depuis le 1990-01-01, ou null. */
export function dateToDays(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text).trim())
  if (!m) return null
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const days = Math.round((ms - DATE_EPOCH) / DAY)
  const back = new Date(ms).toISOString().slice(0, 10)
  return back === m[0] && days >= 0 && days <= 0xffff ? days : null
}

export const daysToDate = (days) => new Date(DATE_EPOCH + days * DAY).toISOString().slice(0, 10)

/** Millisecondes depuis minuit d'une heure « hh:mm[:ss[.mmm]] », ou null. */
export function todToMs(text) {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(String(text).trim())
  if (!m) return null
  const [h, min, s = 0, ms = '0'] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 0), m[4] ?? '0']
  if (h > 23 || min > 59 || s > 59) return null
  return ((h * 60 + min) * 60 + s) * 1000 + Number(ms.padEnd(3, '0'))
}

export function msToTod(ms) {
  const pad = (n, w = 2) => String(n).padStart(w, '0')
  const h = Math.floor(ms / 3_600_000)
  const min = Math.floor(ms / 60_000) % 60
  const s = Math.floor(ms / 1000) % 60
  return `${pad(h)}:${pad(min)}:${pad(s)}.${pad(ms % 1000, 3)}`
}

/**
 * Valeur d'un type depuis une saisie (texte, nombre, booléen) ; lève une erreur traduite si elle
 * n'est pas valide. `length` : longueur maximale d'une chaîne.
 */
export function parseInput(dataType, raw, { length } = {}) {
  const type = DATA_TYPES[dataType]
  if (!type) throw new Error(t('s7.plus.errors.unknownType', { type: dataType }))
  const text = typeof raw === 'string' ? raw.trim() : raw
  const invalid = () => new Error(t('s7.plus.errors.invalidValue', { value: String(raw), type: dataType }))
  switch (type.kind) {
    case 'bool': {
      const s = String(text).toLowerCase()
      if (['1', 'true', 'on', 'vrai', 'yes', 'oui'].includes(s) || text === true || text === 1) return true
      if (['0', 'false', 'off', 'faux', 'no', 'non', ''].includes(s) || text === false || text === 0) return false
      throw invalid()
    }
    case 'int': {
      let big
      try {
        if (typeof text === 'bigint') big = text
        else if (typeof text === 'number') {
          if (!Number.isInteger(text)) throw invalid()
          big = BigInt(text)
        } else {
          const s = String(text).replace(/_/g, '')
          if (!/^[-+]?(\d+|0x[0-9a-f]+|16#[0-9a-f]+)$/i.test(s)) throw invalid()
          const neg = s.startsWith('-')
          const body = s.replace(/^[-+]/, '').replace(/^16#/i, '0x')
          big = BigInt(body) * (neg ? -1n : 1n)
        }
      } catch {
        throw invalid()
      }
      if (big < type.min || big > type.max)
        throw new Error(
          t('s7.plus.errors.outOfRange', { type: dataType, min: type.min.toString(), max: type.max.toString() })
        )
      return exactInteger(big)
    }
    case 'float': {
      const n = typeof text === 'number' ? text : Number(String(text).replace(',', '.'))
      if (text === '' || !Number.isFinite(n)) throw invalid()
      return type.single ? Math.fround(n) : n
    }
    case 'char': {
      const s = String(raw ?? '')
      const code = s.codePointAt(0) ?? 0
      if ([...s].length > 1 || code > type.max) throw invalid()
      return s
    }
    case 'string': {
      const s = String(raw ?? '')
      const max = Math.min(Number(length) || type.maxLength, type.maxLength)
      if ([...s].length > max) throw new Error(t('s7.plus.errors.stringTooLong', { max }))
      if (dataType === 'String' && [...s].some((c) => c.codePointAt(0) > 0xff)) throw invalid()
      return s
    }
    case 'date': {
      if (dateToDays(text) === null) throw invalid()
      return String(text)
    }
    case 'tod': {
      const ms = todToMs(text)
      if (ms === null) throw invalid()
      return msToTod(ms)
    }
    default:
      throw invalid()
  }
}

/** Saisie d'un tableau : valeurs séparées par des virgules ou des points-virgules, ou liste. */
export function parseArrayInput(dataType, raw, count) {
  const items = Array.isArray(raw)
    ? raw
    : String(raw ?? '')
        .replace(/^\s*\[|\]\s*$/g, '')
        .split(/[;,]/)
        .map((s) => s.trim())
  if (items.length === 1 && items[0] === '') items.length = 0
  if (items.length > count) throw new Error(t('s7.plus.errors.tooManyElements', { count }))
  const values = items.map((item) => parseInput(dataType, item))
  while (values.length < count) values.push(defaultValue(dataType))
  return values
}
