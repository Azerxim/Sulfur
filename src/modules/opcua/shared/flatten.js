/**
 * Champs d'une valeur structurée (structure, tableau de structures), à plat : une entrée par valeur
 * de base, avec son chemin (`.position.x`, `[2].label`). Un tableau de valeurs de base reste un seul
 * champ (affiché en JSON). Au-delà de MAX_FIELDS champs, la valeur reste entière (un champ, chemin '').
 */
export const MAX_FIELDS = 200

const isObject = (v) => v !== null && typeof v === 'object'

/** La valeur contient des structures (objet, ou tableau contenant des objets). */
export const hasFields = (value) => isObject(value) && (!Array.isArray(value) || value.some(isObject))

/** [{ path, value }] des champs de `value` ([{ path: '', value }] pour une valeur de base). */
export function flattenValue(value) {
  if (!hasFields(value)) return [{ path: '', value }]
  const fields = []
  const visit = (v, path) => {
    if (fields.length > MAX_FIELDS) return
    if (!hasFields(v)) return void fields.push({ path, value: v })
    if (Array.isArray(v)) v.forEach((item, i) => visit(item, `${path}[${i}]`))
    else for (const [key, item] of Object.entries(v)) visit(item, `${path}.${key}`)
  }
  visit(value, '')
  return fields.length > MAX_FIELDS ? [{ path: '', value }] : fields
}

const same = (a, b) => a === b || (isObject(a) && isObject(b) && JSON.stringify(a) === JSON.stringify(b))

/**
 * Champs qui diffèrent entre deux valeurs : [{ path, old, new }]. Un champ apparu ou disparu (taille
 * d'un tableau modifiée) a `undefined` de l'autre côté.
 */
export function changedFields(previous, next) {
  const before = new Map(flattenValue(previous).map((f) => [f.path, f.value]))
  const after = new Map(flattenValue(next).map((f) => [f.path, f.value]))
  // Forme différente (scalaire devenu structure…) : la valeur entière a changé.
  if (before.has('') !== after.has('')) return same(previous, next) ? [] : [{ path: '', old: previous, new: next }]
  const changes = []
  for (const [path, value] of after) {
    if (!before.has(path) || !same(before.get(path), value)) changes.push({ path, old: before.get(path), new: value })
  }
  for (const [path, value] of before) if (!after.has(path)) changes.push({ path, old: value, new: undefined })
  return changes
}
