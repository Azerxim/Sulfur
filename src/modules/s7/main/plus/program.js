/**
 * Programme de l'automate simulé : blocs de données optimisés et variables API des entrées,
 * sorties et mémentos, construits depuis la liste des variables de la configuration.
 *
 * Un nom à points (`Motor.Speed`) crée une structure ; `count` crée un tableau [0..count-1].
 * Chaque bloc, et chaque structure, a ses informations de type (référence `tiRid`) : la liste des
 * types et des noms de ses membres, explorée par les clients. Les membres d'un bloc sont numérotés
 * (LID) à partir de 0xA, ceux d'une structure à partir de 1 ; un élément de tableau a pour LID son
 * indice.
 */
import { CONTROLLER_AREAS, IDS, OFFSET_INFO, TAG_ATTRIBUTE, dbArea } from './protocol/ids.js'
import { CONTROLLER_AREA_KEYS } from '../../shared/plus/constants.js'
import { initialValue, validateVariable } from '../../shared/plus/variables.js'
import { SOFT_TYPE } from './values.js'
import { t } from '../../shared/i18n'

const FIRST_BLOCK_LID = 0xa
const FIRST_STRUCT_LID = 1
const DB_TYPE_INFO_BASE = 0x92000000
const STRUCT_TYPE_INFO_BASE = 0x93000000

/** CRC-32 du nom (contrôle facultatif de symbole des adresses ; les CPU utilisent leur propre calcul). */
function crc32(text) {
  let crc = 0xffffffff
  for (const byte of Buffer.from(text, 'utf8')) {
    crc ^= byte
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Taille (octets) d'un type dans la disposition « non optimisée » (informations de décalage). */
function byteSize(dataType, length) {
  switch (dataType) {
    case 'Bool':
    case 'Byte':
    case 'SInt':
    case 'USInt':
    case 'Char':
      return 1
    case 'Word':
    case 'Int':
    case 'UInt':
    case 'WChar':
    case 'Date':
      return 2
    case 'String':
      return 2 + length
    case 'WString':
      return 4 + 2 * length
    case 'LWord':
    case 'LInt':
    case 'ULInt':
    case 'LReal':
    case 'LTime':
      return 8
    default:
      return 4
  }
}

/**
 * Programme construit : `blocks` (n° -> bloc), `areas` (I/Q/M -> zone), `typeInfos` (tiRid ->
 * { name, node }) et `variables` (id de la variable de configuration -> feuille).
 */
export function buildProgram(config) {
  const blocks = new Map()
  const areas = new Map()
  const typeInfos = new Map()
  const variables = new Map()
  let structSeq = 0

  const container = (name, tiRid, firstLid) => {
    const node = { kind: 'struct', name, tiRid, members: [], byName: new Map(), nextLid: firstLid }
    typeInfos.set(tiRid, { name, node })
    return node
  }

  for (const b of config.blocks ?? []) {
    const number = Number(b.number)
    if (!Number.isInteger(number) || number < 1 || number > 59999)
      throw new Error(t('s7.plus.errors.invalidDbNumber', { number: b.number }))
    if (blocks.has(number)) throw new Error(t('s7.plus.errors.duplicateDb', { number }))
    const name = String(b.name ?? '').trim() || `DB${number}`
    if ([...blocks.values()].some((x) => x.name.toLowerCase() === name.toLowerCase()))
      throw new Error(t('s7.plus.errors.duplicateDbName', { name }))
    const tiRid = (DB_TYPE_INFO_BASE + number) >>> 0
    blocks.set(number, { number, name, rid: dbArea(number), tiRid, root: container(name, tiRid, FIRST_BLOCK_LID) })
  }
  for (const key of CONTROLLER_AREA_KEYS) {
    const { rid, typeInfo } = CONTROLLER_AREAS[key]
    areas.set(key, { key, rid, tiRid: typeInfo, root: container(key, typeInfo, FIRST_BLOCK_LID) })
  }

  for (const def of config.variables ?? []) {
    const shape = validateVariable(def, config.blocks)
    const owner = shape.block.kind === 'db' ? blocks.get(shape.block.number) : areas.get(shape.block.area)
    let node = owner.root
    shape.path.forEach((name, i) => {
      const key = name.toLowerCase()
      const last = i === shape.path.length - 1
      let child = node.byName.get(key)
      if (last) {
        if (child) throw new Error(t('s7.plus.errors.duplicateVariable', { name: def.name }))
        child = {
          kind: 'var',
          name,
          lid: node.nextLid++,
          def,
          ...shape,
          readOnly: !!def.readOnly,
          value: initialValue(def, shape),
          owner
        }
        variables.set(def.id, child)
      } else if (!child) {
        child = container(name, (STRUCT_TYPE_INFO_BASE + ++structSeq) >>> 0, FIRST_STRUCT_LID)
        child.lid = node.nextLid++
      } else if (child.kind !== 'struct') {
        throw new Error(t('s7.plus.errors.duplicateVariable', { name: def.name }))
      }
      if (!node.byName.has(key)) {
        node.byName.set(key, child)
        node.members.push(child)
      }
      node = child
    })
  }
  return { blocks, areas, typeInfos, variables }
}

/** Membre d'un conteneur par LID. */
export const memberByLid = (node, lid) => node.members.find((m) => m.lid === lid)

/**
 * Cible d'une adresse : { owner, node, index } (`index` : élément d'un tableau), { typeInfoRid }
 * (LID 1 d'un DB), ou { error }.
 */
export function resolveAddress(program, address, errors) {
  const { area, subArea, lids } = address
  const db = [...program.blocks.values()].find((b) => b.rid === area >>> 0)
  const zone = [...program.areas.values()].find((a) => a.rid === area)
  const owner = db ?? zone
  if (!owner) return { error: errors.NOT_FOUND }
  if (subArea !== (db ? IDS.DBValueActual : IDS.ControllerAreaValueActual)) return { error: errors.NOT_SUPPORTED }
  if (db && lids.length === 1 && lids[0] === 1) return { typeInfoRid: db.tiRid }
  if (!lids.length) return { error: errors.NOT_SUPPORTED }
  let node = owner.root
  for (let i = 0; i < lids.length; i++) {
    if (node.kind === 'struct') {
      node = memberByLid(node, lids[i])
      if (!node) return { error: errors.NOT_FOUND }
      continue
    }
    // Élément d'un tableau : dernier identifiant de l'adresse.
    if (node.count && i === lids.length - 1) {
      if (lids[i] >= node.count) return { error: errors.OUT_OF_RANGE }
      return { owner, node, index: lids[i] }
    }
    return { error: errors.NOT_FOUND }
  }
  if (node.kind === 'struct') return { error: errors.NOT_SUPPORTED }
  return { owner, node }
}

/** Éléments de la liste des types et noms d'un conteneur (informations de type). */
export function typeInfoLists(node) {
  const vartypes = []
  const varnames = []
  let offset = 0
  for (const m of node.members) {
    const attributes = (kind) =>
      (kind << 12) |
      TAG_ATTRIBUTE.HMI_VISIBLE |
      TAG_ATTRIBUTE.HMI_ACCESSIBLE |
      TAG_ATTRIBUTE.OPTIMIZED_ACCESS |
      (m.readOnly ? TAG_ATTRIBUTE.HMI_READONLY : 0)
    let element
    if (m.kind === 'struct') {
      element = {
        softType: 17,
        attributes: attributes(OFFSET_INFO.STRUCT),
        offset: { optimized: offset, nonOptimized: offset, relationId: m.tiRid }
      }
    } else if (m.count) {
      element = {
        softType: SOFT_TYPE[m.dataType],
        attributes: attributes(OFFSET_INFO.ARRAY_1DIM),
        offset: { optimized: offset, nonOptimized: offset, lowerBound: 0, count: m.count }
      }
      offset += byteSize(m.dataType, m.length) * m.count
    } else if (m.length !== undefined) {
      element = {
        softType: SOFT_TYPE[m.dataType],
        attributes: attributes(OFFSET_INFO.STRING),
        offset: { optimized: offset, nonOptimized: offset, maxLength: m.length }
      }
      offset += byteSize(m.dataType, m.length)
    } else {
      element = {
        softType: SOFT_TYPE[m.dataType],
        attributes: attributes(OFFSET_INFO.STD),
        offset: { optimized: offset, nonOptimized: offset }
      }
      offset += byteSize(m.dataType)
    }
    vartypes.push({ lid: m.lid, symbolCrc: crc32(m.name), bitOffsetInfo: 0, ...element })
    varnames.push(m.name)
  }
  return { vartypes, varnames }
}
