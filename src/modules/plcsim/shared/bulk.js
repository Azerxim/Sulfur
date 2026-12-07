import { TEXT_TYPES } from './constants'
import { t } from './i18n'

/**
 * Modifications groupées : les variables de la table dont le nom correspond à une expression
 * régulière reçoivent une valeur (`set`, qui peut reprendre les groupes capturés : $1, $<nom>),
 * sont inversées (`toggle`, booléens) ou incrémentées (`add`, numériques).
 */
export const BULK_OPERATIONS = ['set', 'toggle', 'add']

/** Expression régulière de sélection (sans drapeau `g` : `test` reste sans état), ou null si vide. */
export function compileRegex(pattern, { caseSensitive = false } = {}) {
  const source = String(pattern ?? '')
  if (!source.trim()) return null
  try {
    return new RegExp(source, caseSensitive ? '' : 'i')
  } catch (err) {
    throw new Error(t('plcsim.errors.invalidRegex', { message: err.message }), { cause: err })
  }
}

/** Variables dont le nom correspond à l'expression (et au type de données, s'il est indiqué). */
export function matchTags(tags, regex, { dataType = '' } = {}) {
  if (!regex) return []
  return (tags ?? []).filter((tag) => (!dataType || tag.dataType === dataType) && regex.test(tag.name))
}

/** Valeur saisie où $1…$99, $<nom>, $& et $$ sont remplacés par la correspondance `match`. */
export function expandTemplate(template, match) {
  const text = String(template ?? '')
  if (!match) return text
  return text.replace(/\$(\$|&|<([^>]+)>|(\d{1,2}))/g, (whole, token, group, index) => {
    if (token === '$') return '$'
    if (token === '&') return match[0]
    if (group !== undefined) return match.groups?.[group] ?? ''
    // Comme String.prototype.replace : $10 sans dixième groupe vaut $1 suivi de « 0 ».
    const i = Number(index)
    if (i > 0 && i < match.length) return match[i] ?? ''
    const first = Number(index[0])
    if (index.length === 2 && first > 0 && first < match.length) return (match[first] ?? '') + index[1]
    return whole
  })
}

/** Type d'appel numérique (ni booléen, ni texte). */
export const isNumericType = (type) => !!type && type !== 'Bool' && !TEXT_TYPES.includes(type)

/** Opération applicable à une variable de ce type d'appel. */
export function supportsOperation(operation, type) {
  if (operation === 'toggle') return type === 'Bool'
  if (operation === 'add') return isNumericType(type)
  return BULK_OPERATIONS.includes(operation)
}

/** Éléments transmis à `bulkWrite` : { name, type, value } (valeur propre à chaque variable pour `set`). */
export function bulkItems(tags, regex, operation, value) {
  return tags
    .filter((tag) => supportsOperation(operation, tag.type))
    .map((tag) => ({
      name: tag.name,
      type: tag.type,
      value: operation === 'set' ? expandTemplate(value, tag.name.match(regex)) : operation === 'add' ? value : null
    }))
}

// --- Aide à l'écriture des expressions --------------------------------------------------------

/** Texte littéral échappé pour une expression régulière. */
export const escapeRegex = (text) => String(text ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Expression d'un motif à jokers : `*` (texte quelconque) et `?` (un caractère), chacun capturé
 * pour être repris dans la valeur ($1, $2…). Le motif porte sur le nom entier.
 */
export function wildcardToRegex(pattern) {
  const text = String(pattern ?? '').trim()
  if (!text) return ''
  const body = [...text].map((ch) => (ch === '*' ? '(.*)' : ch === '?' ? '(.)' : escapeRegex(ch))).join('')
  return `^${body}$`
}

/** Expression d'un nom de variable ; `generalizeDigits` : chaque nombre devient un groupe (\d+). */
export function regexFromName(name, { generalizeDigits = false } = {}) {
  const text = String(name ?? '')
  if (!text) return ''
  const body = generalizeDigits
    ? text
        .split(/(\d+)/)
        .map((part, i) => (i % 2 ? '(\\d+)' : escapeRegex(part)))
        .join('')
    : escapeRegex(text)
  return `^${body}$`
}

/** Expression d'un nœud de l'arborescence : la variable elle-même, ou tout ce qu'il contient. */
export function regexFromNode(node, options) {
  const base = regexFromName(node.path, options)
  if (!base || node.tag) return base
  return `${base.slice(0, -1)}[.[].*$`
}

/** Correspondance de l'expression dans un nom, pour la surligner : { before, match, after, groups } ou null. */
export function highlightMatch(name, regex) {
  if (!regex) return null
  const m = String(name).match(regex)
  if (!m) return null
  const at = m.index ?? 0
  return {
    before: name.slice(0, at),
    match: m[0],
    after: name.slice(at + m[0].length),
    groups: [
      ...m.slice(1).map((v, i) => [`$${i + 1}`, v]),
      ...Object.entries(m.groups ?? {}).map(([k, v]) => [`$<${k}>`, v])
    ].filter(([, v]) => v !== undefined)
  }
}
