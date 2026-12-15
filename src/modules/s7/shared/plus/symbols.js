/**
 * Symboles des variables, comme dans TIA Portal : `"Bloc".Membre.Sous_membre[3]` pour un bloc de
 * données, `"Variable_API"` pour une variable des entrées, sorties ou mémentos. Les guillemets sont
 * facultatifs pour les noms sans caractère spécial. Les indices de tableau : `[i]` ou `[i, j]`.
 *
 * Adresse brute : chaîne d'accès en hexadécimal (`8A0E0001.A.1`) : zone puis identifiants (LID).
 */
import { t } from '../i18n'

/** Segments d'un symbole : [{ name, indexes: [] }]. Lève une erreur traduite si la syntaxe est invalide. */
export function parseSymbol(text) {
  const src = String(text ?? '').trim()
  const invalid = () => new Error(t('s7.plus.errors.invalidSymbol', { symbol: src }))
  if (!src) throw invalid()
  const segments = []
  let i = 0
  while (i < src.length) {
    let name
    if (src[i] === '"') {
      const close = src.indexOf('"', i + 1)
      if (close < 0) throw invalid()
      name = src.slice(i + 1, close)
      i = close + 1
    } else {
      const m = /^[^."[\]]+/.exec(src.slice(i))
      if (!m) throw invalid()
      name = m[0].trim()
      i += m[0].length
    }
    if (!name) throw invalid()
    const indexes = []
    while (src[i] === '[') {
      const close = src.indexOf(']', i)
      if (close < 0) throw invalid()
      for (const part of src.slice(i + 1, close).split(',')) {
        const n = Number(part.trim())
        if (!Number.isInteger(n) || part.trim() === '') throw invalid()
        indexes.push(n)
      }
      i = close + 1
    }
    segments.push({ name, indexes })
    if (i >= src.length) break
    if (src[i] !== '.') throw invalid()
    i++
    if (i >= src.length) throw invalid()
  }
  return segments
}

const quote = (name) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `"${name}"`)

/** Texte d'un symbole à partir de ses segments (premier segment toujours entre guillemets). */
export function formatSymbol(segments) {
  return segments
    .map(
      ({ name, indexes = [] }, i) =>
        (i === 0 ? `"${name}"` : quote(name)) + (indexes.length ? `[${indexes.join(',')}]` : '')
    )
    .join('.')
}

/** Chaîne d'accès brute « 8A0E0001.A.1 » : { area, lids }, ou null si ce n'en est pas une. */
export function parseAccessString(text) {
  const src = String(text ?? '').trim()
  if (!/^[0-9a-f]+(\.[0-9a-f]+)+$/i.test(src)) return null
  const [area, ...lids] = src.split('.').map((part) => parseInt(part, 16))
  if (lids.some((n) => n > 0xffffffff) || area > 0xffffffff) return null
  return { area: area >>> 0, lids }
}

export const formatAccessString = (area, lids) =>
  [area, ...lids].map((n) => (n >>> 0).toString(16).toUpperCase()).join('.')
