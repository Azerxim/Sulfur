import {
  AREAS,
  DATA_TYPES,
  DEFAULT_STRING_LENGTH,
  MAX_ARRAY_COUNT,
  MAX_STRING_LENGTH,
  MAX_WSTRING_LENGTH,
  STRING_TYPES
} from './constants'
import { t } from './i18n'

/**
 * Adresses S7, en notation internationale ou allemande, avec ou sans « % » :
 *   DB1.DBX0.0  DB1.DBB2  DB1.DBW4  DB1.DBD8     (blocs de données)
 *   I0.1  IB0  IW2  ID4  (E…)  Q0.0  QB1 (A…)  M10.3  MB0  MW10  MD20
 * Résultat : { area: 'DB' | 'I' | 'Q' | 'M', db, offset, bit, size }, `bit` null hors adresse de bit,
 * `size` = lettre de taille ('X', 'B', 'W', 'D').
 */
const DB_PATTERN = /^%?DB(\d+)\.DB([XBWD])(\d+)(?:\.(\d+))?$/i
const AREA_PATTERN = /^%?([IEQAM])([XBWD]?)(\d+)(?:\.(\d+))?$/i

const LETTER_TO_AREA = Object.fromEntries(
  Object.entries(AREAS).flatMap(([key, a]) => (a.letters ?? []).map((letter) => [letter, key]))
)

export function parseAddress(text) {
  const raw = String(text ?? '')
    .trim()
    .replace(/\s+/g, '')
  let m = DB_PATTERN.exec(raw)
  if (m) {
    const [, db, size, offset, bit] = m
    return checked(raw, { area: 'DB', db: Number(db), size: size.toUpperCase(), offset: Number(offset), bit })
  }
  m = AREA_PATTERN.exec(raw)
  if (m) {
    const [, letter, size, offset, bit] = m
    return checked(raw, {
      area: LETTER_TO_AREA[letter.toUpperCase()],
      db: 0,
      size: (size || (bit !== undefined ? 'X' : 'B')).toUpperCase(),
      offset: Number(offset),
      bit
    })
  }
  throw new Error(t('s7.errors.invalidAddress', { address: raw || '—' }))
}

function checked(raw, { bit, ...address }) {
  const isBit = address.size === 'X'
  if (isBit !== (bit !== undefined)) throw new Error(t('s7.errors.invalidAddress', { address: raw }))
  const b = isBit ? Number(bit) : null
  if (isBit && b > 7) throw new Error(t('s7.errors.invalidBit', { address: raw }))
  if (address.area === 'DB' && (address.db < 1 || address.db > 65535))
    throw new Error(t('s7.errors.invalidDb', { address: raw }))
  if (address.offset > 0xffff) throw new Error(t('s7.errors.invalidAddress', { address: raw }))
  return { ...address, bit: b }
}

/** Longueur effective d'une chaîne : 1 à 254 (String) ou 1 à 16382 (WString). */
export const stringLength = (length, dataType = 'String') =>
  Math.min(
    dataType === 'WString' ? MAX_WSTRING_LENGTH : MAX_STRING_LENGTH,
    Math.max(1, Math.round(Number(length)) || DEFAULT_STRING_LENGTH)
  )

/** Nombre d'octets occupés par une valeur (1 pour un booléen). */
export function typeSize(dataType, length) {
  if (!(dataType in DATA_TYPES)) throw new Error(t('s7.errors.unknownType', { type: dataType }))
  if (dataType === 'String') return 2 + stringLength(length)
  if (dataType === 'WString') return 4 + 2 * stringLength(length, 'WString')
  return DATA_TYPES[dataType] || 1
}

/** Nombre d'éléments d'un tableau (0 : valeur simple), vérifié. */
export function arrayCount(count) {
  const n = Number(count ?? 0) || 0
  if (!Number.isInteger(n) || n < 0 || n > MAX_ARRAY_COUNT)
    throw new Error(t('s7.errors.invalidCount', { max: MAX_ARRAY_COUNT }))
  return n
}

/**
 * Octets occupés par une valeur ou un tableau : éléments contigus ; un tableau de booléens est
 * rangé bit à bit à partir du bit de l'adresse (comme dans un bloc de données standard).
 */
export function valueSize(dataType, { length, count = 0, bit = 0 } = {}) {
  if (dataType === 'Bool') return count ? Math.ceil(((bit ?? 0) + count) / 8) : 1
  return typeSize(dataType, length) * (count || 1)
}

/** Lettre de taille correspondant à un type (adresses affichées). */
function sizeLetter(dataType) {
  if (dataType === 'Bool') return 'X'
  if (STRING_TYPES.includes(dataType) || DATA_TYPES[dataType] === 8) return 'B'
  return { 2: 'W', 4: 'D' }[DATA_TYPES[dataType]] ?? 'B'
}

/** Type proposé par défaut pour une adresse saisie. */
export const defaultType = (size) => ({ X: 'Bool', B: 'Byte', W: 'Int', D: 'Real' })[size] ?? 'Byte'

/** Adresse canonique : `DB1.DBD4`, `MW10`, `I0.1`… */
export function formatAddress({ area, db, offset, bit }, dataType) {
  const letter = sizeLetter(dataType)
  const suffix = letter === 'X' ? `${offset}.${bit ?? 0}` : `${offset}`
  if (area === 'DB') return `DB${db}.DB${letter}${suffix}`
  return `${area}${letter === 'X' ? '' : letter}${suffix}`
}

/**
 * Adresse d'une valeur typée, vérifiée : un booléen exige un numéro de bit, les autres types une
 * adresse d'octet. `count` : nombre d'éléments d'un tableau (0 : valeur simple). Retourne
 * { area, db, offset, bit, size (octets), dataType, length, count, text }.
 */
export function resolveAddress(text, dataType, length, count = 0) {
  const address = parseAddress(text)
  const bit = dataType === 'Bool'
  if (bit && address.bit === null)
    throw new Error(t('s7.errors.boolNeedsBit', { address: formatAddress(address, 'Byte') }))
  if (!bit && address.bit !== null) throw new Error(t('s7.errors.typeNeedsByte', { type: dataType }))
  const n = arrayCount(count)
  return {
    ...address,
    dataType,
    length: STRING_TYPES.includes(dataType) ? stringLength(length, dataType) : undefined,
    count: n,
    size: valueSize(dataType, { length, count: n, bit: address.bit }),
    text: formatAddress(address, dataType)
  }
}
