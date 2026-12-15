/** Variables de l'automate simulé : bloc, nom (structures), type, tableau, chaîne. Partagé avec l'interface. */
import { CONTROLLER_AREA_KEYS } from './constants.js'
import {
  DATA_TYPES,
  DEFAULT_STRING_LENGTH,
  MAX_ARRAY_COUNT,
  defaultValue,
  isArrayableType,
  parseArrayInput,
  parseInput
} from './types.js'
import { t } from '../i18n'

/** Bloc d'une variable (`DB1`, `I`…) : { kind: 'db', number } ou { kind: 'area', area }, ou null. */
export function parseBlock(text) {
  const s = String(text ?? '')
    .trim()
    .toUpperCase()
  if (CONTROLLER_AREA_KEYS.includes(s)) return { kind: 'area', area: s }
  const m = /^DB(\d+)$/.exec(s)
  const number = m ? Number(m[1]) : NaN
  return Number.isInteger(number) && number >= 1 && number <= 59999 ? { kind: 'db', number } : null
}

const NAME_PATTERN = /^[^."[\]]{1,128}$/

/**
 * Vérifie une variable de la configuration ; lève une erreur traduite. Retourne
 * { block, path, dataType, count, length }.
 */
export function validateVariable(def, blocks = []) {
  const label = def?.name || '?'
  const fail = (key, params = {}) => new Error(t(`s7.plus.errors.${key}`, { name: label, ...params }))
  const block = parseBlock(def?.block)
  if (!block) throw fail('invalidBlock', { block: def?.block ?? '' })
  if (block.kind === 'db' && !blocks.some((b) => Number(b.number) === block.number))
    throw fail('unknownBlock', { block: def.block })
  const path = String(def?.name ?? '')
    .split('.')
    .map((s) => s.trim())
  if (!path.length || path.some((s) => !NAME_PATTERN.test(s))) throw fail('invalidName')
  if (block.kind === 'area' && path.length > 1) throw fail('areaStruct')
  if (!DATA_TYPES[def.dataType]) throw fail('unknownType', { type: def.dataType })
  const count = Number(def.count) || 0
  if (!Number.isInteger(count) || count < 0 || count > MAX_ARRAY_COUNT)
    throw fail('invalidCount', { max: MAX_ARRAY_COUNT })
  if (count && !isArrayableType(def.dataType)) throw fail('arrayType', { type: def.dataType })
  const kind = DATA_TYPES[def.dataType].kind
  const length = kind === 'string' ? Number(def.length) || DEFAULT_STRING_LENGTH : undefined
  if (length !== undefined && (!Number.isInteger(length) || length < 1 || length > DATA_TYPES[def.dataType].maxLength))
    throw fail('invalidLength', { max: DATA_TYPES[def.dataType].maxLength })
  return { block, path, dataType: def.dataType, count, length }
}

/** Valeur initiale d'une variable (valeur par défaut si la saisie n'est pas valide). */
export function initialValue(def, { dataType, count, length }) {
  try {
    if (count) return parseArrayInput(dataType, def.initialValue ?? '', count)
    return parseInput(dataType, def.initialValue ?? defaultValue(dataType), { length })
  } catch {
    return count ? Array.from({ length: count }, () => defaultValue(dataType)) : defaultValue(dataType)
  }
}
