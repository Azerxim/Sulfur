/**
 * Table des variables d'une instance : entrées brutes de l'API (structures et tableaux non
 * développés) développées en variables lisibles, et arborescence pour les parcourir.
 *
 * Entrée brute : { name, area, dataType, primitive, offset, bit, readable?, dimensions?: [{ start, count }] }.
 * Un tableau de structures peut être décrit par une entrée `Struct` avec dimensions suivie de ses
 * membres sans indice (`DB.Tab.x`) : ils sont développés en `DB.Tab[0].x`, `DB.Tab[1].x`…
 */

/** Éléments développés au plus par tableau (toutes dimensions confondues). */
export const MAX_ARRAY_ELEMENTS = 1024
/** Variables développées au plus pour une instance. */
export const MAX_TAGS = 50_000

const TEXT_DATA_TYPES = ['String', 'WString']

/** Dimensions d'une entrée (PowerShell 5.1 peut sérialiser un tableau d'un élément en objet). */
const dimensionsOf = (entry) =>
  Array.isArray(entry.dimensions) ? entry.dimensions : entry.dimensions ? [entry.dimensions] : []

/** Variable lisible par nom : type primitif, ou chaîne. */
export function isReadable(entry) {
  if (typeof entry.readable === 'boolean') return entry.readable
  return !['Struct', 'Unspecific'].includes(entry.primitive) || TEXT_DATA_TYPES.includes(entry.dataType)
}

/** Suffixes d'indices d'un tableau : [0], [1]… ou [0,0], [0,1]… (au plus `max`). */
export function arraySuffixes(dimensions, max = MAX_ARRAY_ELEMENTS) {
  let list = ['']
  let truncated = false
  for (const dim of dimensions ?? []) {
    const next = []
    const start = Number(dim.start) || 0
    const count = Math.max(0, Number(dim.count) || 0)
    outer: for (const prefix of list) {
      for (let i = 0; i < count; i++) {
        if (next.length >= max) {
          truncated = true
          break outer
        }
        next.push(prefix ? `${prefix},${start + i}` : `${start + i}`)
      }
    }
    list = next
  }
  return { list: list.map((s) => `[${s}]`), truncated }
}

/** Variables lisibles de la table : { tags, truncated } (tableaux développés, structures traversées). */
export function expandTags(entries, { maxArray = MAX_ARRAY_ELEMENTS, maxTags = MAX_TAGS } = {}) {
  const list = Array.isArray(entries) ? entries : []
  const structArrays = list
    .filter((e) => !isReadable(e) && dimensionsOf(e).length)
    .map((e) => ({ name: e.name, ...arraySuffixes(dimensionsOf(e), maxArray) }))
  const tags = []
  let truncated = false
  for (const entry of list) {
    if (!isReadable(entry)) continue
    // Membres de tableaux de structures décrits sans indice : un indice est inséré après chaque
    // tableau englobant, du plus extérieur (qui varie le plus lentement) au plus intérieur.
    const prefixes = structArrays
      .filter((s) => entry.name.startsWith(`${s.name}.`))
      .sort((a, b) => a.name.length - b.name.length)
    let names = ['']
    let from = 0
    for (const p of prefixes) {
      const piece = entry.name.slice(from, p.name.length)
      names = names.flatMap((n) => p.list.map((suffix) => n + piece + suffix))
      from = p.name.length
      truncated ||= p.truncated
    }
    names = names.map((n) => n + entry.name.slice(from))
    if (dimensionsOf(entry).length) {
      const own = arraySuffixes(dimensionsOf(entry), maxArray)
      names = names.flatMap((n) => own.list.map((suffix) => n + suffix))
      truncated ||= own.truncated
    }
    const { dimensions: _dimensions, readable: _readable, ...base } = entry
    for (const name of names) {
      if (tags.length >= maxTags) return { tags, truncated: true }
      tags.push({ ...base, name })
    }
  }
  return { tags, truncated }
}

/** Segments d'un nom : `"DB 1".Tab[3].x` → ['"DB 1"', 'Tab', '[3]', 'x']. */
export function splitName(name) {
  const segments = []
  let current = ''
  let quoted = false
  const push = () => {
    if (current) segments.push(current)
    current = ''
  }
  for (const ch of String(name ?? '')) {
    if (ch === '"') {
      quoted = !quoted
      current += ch
    } else if (quoted) {
      current += ch
    } else if (ch === '.') {
      push()
    } else if (ch === '[') {
      push()
      current = '['
    } else if (ch === ']') {
      current += ch
      push()
    } else {
      current += ch
    }
  }
  push()
  return segments
}

/**
 * Arborescence des variables : nœuds { path, label, children, tag, count }. `path` est le début du
 * nom des variables du nœud (le nom complet pour une variable), `count` le nombre de variables.
 */
export function buildTree(tags) {
  const root = { path: '', label: '', children: [], index: new Map(), tag: null, count: 0 }
  for (const tag of tags ?? []) {
    let node = root
    node.count++
    for (const segment of splitName(tag.name)) {
      let child = node.index.get(segment)
      if (!child) {
        const path = segment.startsWith('[') || !node.path ? node.path + segment : `${node.path}.${segment}`
        child = { path, label: segment, children: [], index: new Map(), tag: null, count: 0 }
        node.index.set(segment, child)
        node.children.push(child)
      }
      child.count++
      node = child
    }
    node.tag = tag
  }
  const clean = (node) => {
    delete node.index
    node.isArray = node.children.length > 0 && node.children.every((c) => c.label.startsWith('['))
    node.children.forEach(clean)
    return node
  }
  return clean(root)
}
