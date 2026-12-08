import { DATA_TYPES } from './constants'
import { NAME_PATTERN } from './fields'

/**
 * Types structurés du serveur : { id, name, fields: [{ name, dataType, array }] }. Un champ est d'un
 * type de base (DATA_TYPES) ou d'un autre type structuré (structures imbriquées), éventuellement en
 * tableau ; un type ne peut pas se contenir lui-même, même indirectement.
 */

/** Types possibles pour un champ du type `name` (ou d'un argument de méthode, sans `name`). */
export const fieldTypes = (structures, name) => [
  ...DATA_TYPES,
  ...structures.map((s) => s.name).filter((other) => other && other !== name)
]

/** Types structurés dont `name` dépend, directement ou non (ensemble des noms). */
function dependencies(byName, name, seen = new Set()) {
  for (const field of byName.get(name)?.fields ?? []) {
    if (!byName.has(field.dataType) || seen.has(field.dataType)) continue
    seen.add(field.dataType)
    dependencies(byName, field.dataType, seen)
  }
  return seen
}

/**
 * Problème d'un type structuré, ou null : 'name' (nom invalide ou en double), 'fields' (aucun champ),
 * 'type' (champ d'un type inconnu ou invalide), 'cycle' (le type se contient lui-même).
 */
export function structureProblem(structure, structures) {
  if (!NAME_PATTERN.test(structure.name ?? '') || DATA_TYPES.includes(structure.name)) return 'name'
  if (structures.filter((s) => s.name === structure.name).length > 1) return 'name'
  if (!structure.fields?.length) return 'fields'
  const types = fieldTypes(structures, structure.name)
  if (structure.fields.some((f) => !NAME_PATTERN.test(f.name ?? '') || !types.includes(f.dataType))) return 'type'
  const byName = new Map(structures.map((s) => [s.name, s]))
  if (dependencies(byName, structure.name).has(structure.name)) return 'cycle'
  return null
}

/** Types dans l'ordre de leurs dépendances : un type vient après ceux qu'il utilise. */
export function structureOrder(structures) {
  const byName = new Map(structures.map((s) => [s.name, s]))
  const done = new Set()
  const order = []
  const visit = (structure, path = new Set()) => {
    if (done.has(structure.name) || path.has(structure.name)) return
    path.add(structure.name)
    for (const field of structure.fields ?? []) {
      const nested = byName.get(field.dataType)
      if (nested) visit(nested, path)
    }
    done.add(structure.name)
    order.push(structure)
  }
  for (const structure of structures) visit(structure)
  return order
}
