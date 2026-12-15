/**
 * Objets S7CommPlus : un objet (balise 0xA1) porte une référence (RID), une classe, des attributs
 * (0xA3), des objets enfants, des relations (0xA4) et, pour les informations de type, la liste des
 * types (0xAB) et des noms (0xAC) de ses variables ; il se termine par 0xA2.
 *
 * Objet : { rid, classId, classFlags, attributeId, attributes: Map<id, PValue>, objects: [],
 * relations: [[id, valeur]], vartypes?: [élément], varnames?: [nom] }.
 */
import { ELEMENT, IDS, OFFSET_INFO, TAG_ATTRIBUTE } from './ids.js'
import { ProtocolError, Writer, readValue, writeValue } from './codec.js'

export function createObject({ rid = 0, classId = 0, classFlags = 0, attributeId = 0 } = {}) {
  return { rid, classId, classFlags, attributeId, attributes: new Map(), objects: [], relations: [] }
}

export function writeObject(w, obj) {
  w.u8(ELEMENT.START_OF_OBJECT)
    .u32(obj.rid)
    .vlq(obj.classId)
    .vlq(obj.classFlags ?? 0)
    .vlq(obj.attributeId ?? 0)
  for (const [id, value] of obj.attributes ?? []) writeValue(w.u8(ELEMENT.ATTRIBUTE).vlq(id), value)
  if (obj.vartypes?.length) writeVartypeList(w.u8(ELEMENT.VARTYPE_LIST), obj.vartypes)
  if (obj.varnames?.length) writeVarnameList(w.u8(ELEMENT.VARNAME_LIST), obj.varnames)
  for (const child of obj.objects ?? []) writeObject(w, child)
  for (const [id, value] of obj.relations ?? []) w.u8(ELEMENT.RELATION).vlq(id).u32(value)
  return w.u8(ELEMENT.TERMINATING_OBJECT)
}

/** Lit un objet (balise 0xA1 comprise) et ses éléments jusqu'à sa balise de fin. */
export function readObject(r) {
  if (r.u8() !== ELEMENT.START_OF_OBJECT) throw new ProtocolError('Objet S7CommPlus attendu')
  const obj = createObject({ rid: r.u32(), classId: r.vlq(), classFlags: r.vlq(), attributeId: r.vlq() })
  for (;;) {
    const tag = r.peek()
    if (tag === ELEMENT.START_OF_OBJECT) {
      obj.objects.push(readObject(r))
      continue
    }
    r.u8()
    switch (tag) {
      case ELEMENT.TERMINATING_OBJECT:
        return obj
      case ELEMENT.ATTRIBUTE: {
        const id = r.vlq()
        obj.attributes.set(id, readValue(r))
        break
      }
      case ELEMENT.RELATION:
        obj.relations.push([r.vlq(), r.u32()])
        break
      case ELEMENT.START_OF_TAG_DESCRIPTION:
      case ELEMENT.TERMINATING_TAG_DESCRIPTION:
        break
      case ELEMENT.VARTYPE_LIST:
        obj.vartypes = readVartypeList(r)
        break
      case ELEMENT.VARNAME_LIST:
        obj.varnames = readVarnameList(r)
        break
      default:
        throw new ProtocolError(`Élément d'objet inconnu : 0x${tag.toString(16)}`)
    }
  }
}

/** Objets qui se suivent (réponse d'exploration). */
export function readObjectList(r) {
  const list = []
  while (r.remaining && r.peek() === ELEMENT.START_OF_OBJECT) list.push(readObject(r))
  return list
}

/** Objets d'une arborescence, à plat. */
export function* walkObjects(objects) {
  for (const obj of objects) {
    yield obj
    yield* walkObjects(obj.objects)
  }
}

/** Qualificatif d'objet qui suit la liste des adresses de nombreuses requêtes. */
export function writeObjectQualifier(w) {
  w.u32(IDS.ObjectQualifier)
  writeValue(w.vlq(IDS.ParentRID), { type: 'RID', value: 0 })
  writeValue(w.vlq(IDS.CompositionAID), { type: 'AID', value: 0 })
  writeValue(w.vlq(IDS.KeyQualifier), { type: 'UDInt', value: 0 })
  return w.u8(0)
}

/** Lit le qualificatif d'objet : identifiant puis paires (id, valeur) jusqu'à 0. */
export function readObjectQualifier(r) {
  if (r.u32() !== IDS.ObjectQualifier) throw new ProtocolError('Qualificatif d’objet attendu')
  const fields = {}
  for (let id = r.vlq(); id > 0; id = r.vlq()) fields[id] = readValue(r)
  return fields
}

// --- Informations de type -------------------------------------------------------------------

/**
 * Élément de la liste des types : { lid, symbolCrc, softType, attributes, bitOffsetInfo, offset }
 * avec `offset` selon le type d'informations de décalage (bits 12 à 15 de `attributes`) :
 * { optimized, nonOptimized, maxLength?, lowerBound?, count?, lowerBounds?, counts?, relationId? }.
 */
export const offsetInfoType = (element) => (element.attributes & TAG_ATTRIBUTE.OFFSET_INFO_TYPE) >> 12

function writeOffset(w, kind, o = {}) {
  const u32s = (values) => values.forEach((v) => w.u32le(v ?? 0))
  const dims = () => {
    for (let d = 0; d < 6; d++) w.i32le(o.lowerBounds?.[d] ?? 0)
    for (let d = 0; d < 6; d++) w.u32le(o.counts?.[d] ?? 0)
  }
  switch (kind) {
    case OFFSET_INFO.STD:
      return w.u16le(o.optimized ?? 0).u16le(o.nonOptimized ?? 0)
    case OFFSET_INFO.STRUCT_ELEM_STD:
      return w.u16le(o.nonOptimized ?? 0).u16le(o.optimized ?? 0)
    case OFFSET_INFO.STRING:
    case OFFSET_INFO.STRUCT_ELEM_STRING:
      return w
        .u16le(o.maxLength ?? 0)
        .u16le(o.info2 ?? (o.maxLength ?? 0) + 2)
        .u32le(o.optimized ?? 0)
        .u32le(o.nonOptimized ?? 0)
    case OFFSET_INFO.ARRAY_1DIM:
    case OFFSET_INFO.STRUCT_ELEM_ARRAY_1DIM:
      w.u16le(o.info1 ?? 0).u16le(o.info2 ?? 0)
      u32s([o.optimized, o.nonOptimized])
      return w.i32le(o.lowerBound ?? 0).u32le(o.count ?? 0)
    case OFFSET_INFO.ARRAY_MDIM:
    case OFFSET_INFO.STRUCT_ELEM_ARRAY_MDIM:
      w.u16le(o.info1 ?? 0).u16le(o.info2 ?? 0)
      u32s([o.optimized, o.nonOptimized])
      w.i32le(o.lowerBound ?? 0).u32le(o.count ?? 0)
      dims()
      return w
    case OFFSET_INFO.STRUCT:
    case OFFSET_INFO.STRUCT_ELEM_STRUCT:
      w.u16le(o.info1 ?? 0).u16le(o.info2 ?? 0)
      u32s([o.optimized, o.nonOptimized, o.relationId, 0, 0, 0, 0])
      return w
    case OFFSET_INFO.STRUCT_1DIM:
    case OFFSET_INFO.STRUCT_ELEM_STRUCT_1DIM:
      w.u16le(o.info1 ?? 0).u16le(o.info2 ?? 0)
      u32s([o.optimized, o.nonOptimized])
      w.i32le(o.lowerBound ?? 0).u32le(o.count ?? 0)
      u32s([o.nonOptimizedSize, o.optimizedSize, o.relationId, 0, 0, 0, 0])
      return w
    default:
      throw new ProtocolError(`Informations de décalage non prises en charge : ${kind}`)
  }
}

function readOffset(r, kind) {
  const head = () => ({ info1: r.u16le(), info2: r.u16le(), optimized: r.u32le(), nonOptimized: r.u32le() })
  const dims = (o) => {
    o.lowerBounds = Array.from({ length: 6 }, () => r.i32le())
    o.counts = Array.from({ length: 6 }, () => r.u32le())
    return o
  }
  const skip = (n) => {
    for (let i = 0; i < n; i++) r.u32le()
  }
  switch (kind) {
    case OFFSET_INFO.STD:
      return { optimized: r.u16le(), nonOptimized: r.u16le() }
    case OFFSET_INFO.STRUCT_ELEM_STD: {
      const nonOptimized = r.u16le()
      return { nonOptimized, optimized: r.u16le() }
    }
    case OFFSET_INFO.STRING:
    case OFFSET_INFO.STRUCT_ELEM_STRING: {
      const o = head()
      return { ...o, maxLength: o.info1 }
    }
    case OFFSET_INFO.ARRAY_1DIM:
    case OFFSET_INFO.STRUCT_ELEM_ARRAY_1DIM:
      return { ...head(), lowerBound: r.i32le(), count: r.u32le() }
    case OFFSET_INFO.ARRAY_MDIM:
    case OFFSET_INFO.STRUCT_ELEM_ARRAY_MDIM:
      return dims({ ...head(), lowerBound: r.i32le(), count: r.u32le() })
    case OFFSET_INFO.STRUCT:
    case OFFSET_INFO.STRUCT_ELEM_STRUCT: {
      const o = { ...head(), relationId: r.u32le() }
      skip(4)
      return o
    }
    case OFFSET_INFO.STRUCT_1DIM:
    case OFFSET_INFO.STRUCT_ELEM_STRUCT_1DIM: {
      const o = { ...head(), lowerBound: r.i32le(), count: r.u32le() }
      o.nonOptimizedSize = r.u32le()
      o.optimizedSize = r.u32le()
      o.relationId = r.u32le()
      skip(4)
      return o
    }
    case OFFSET_INFO.STRUCT_MDIM:
    case OFFSET_INFO.STRUCT_ELEM_STRUCT_MDIM: {
      const o = dims({ ...head(), lowerBound: r.i32le(), count: r.u32le() })
      o.nonOptimizedSize = r.u32le()
      o.optimizedSize = r.u32le()
      o.relationId = r.u32le()
      skip(4)
      return o
    }
    case OFFSET_INFO.FB_SFB: {
      const o = { ...head(), relationId: r.u32le() }
      skip(6)
      return o
    }
    case OFFSET_INFO.FB_ARRAY: {
      const o = { ...head(), relationId: r.u32le() }
      skip(6)
      o.count = r.u32le()
      skip(3)
      return dims(o)
    }
    default:
      throw new ProtocolError(`Informations de décalage inconnues : ${kind}`)
  }
}

/** Liste des types : blocs [longueur sur 2 octets][éléments], terminés par un bloc de longueur 0. */
function writeVartypeList(w, elements, firstId = 0) {
  const body = new Writer().u32le(firstId)
  for (const e of elements) {
    body
      .u32le(e.lid)
      .u32le(e.symbolCrc ?? 0)
      .u8(e.softType)
      .u16(e.attributes)
      .u8(e.bitOffsetInfo ?? 0)
    writeOffset(body, offsetInfoType(e), e.offset)
  }
  return writeBlocks(w, body.buffer())
}

function readVartypeList(r) {
  const elements = []
  let length = r.u16()
  if (!length) return elements
  let end = r.pos + length
  r.u32le() // premier identifiant, dans le premier bloc seulement
  while (length) {
    while (r.pos < end) {
      const e = { lid: r.u32le(), symbolCrc: r.u32le(), softType: r.u8(), attributes: r.u16(), bitOffsetInfo: r.u8() }
      e.offset = readOffset(r, offsetInfoType(e))
      elements.push(e)
    }
    length = r.u16()
    end = r.pos + length
  }
  return elements
}

/** Liste des noms : [longueur][caractères UTF-8][0] par nom, en blocs comme la liste des types. */
function writeVarnameList(w, names) {
  const parts = names.map((name) => {
    const bytes = Buffer.from(name, 'utf8').subarray(0, 255)
    return Buffer.concat([Buffer.from([bytes.length]), bytes, Buffer.from([0])])
  })
  return writeBlocks(w, Buffer.concat(parts))
}

function readVarnameList(r) {
  const names = []
  let length = r.u16()
  let end = r.pos + length
  while (length) {
    while (r.pos < end) {
      names.push(r.bytes(r.u8()).toString('utf8'))
      r.u8()
    }
    length = r.u16()
    end = r.pos + length
  }
  return names
}

/** Découpe une liste en blocs d'au plus 0xFFFF octets (les éléments ne sont pas coupés en pratique). */
function writeBlocks(w, body) {
  if (body.length > 0xffff) throw new ProtocolError('Liste de variables trop longue')
  return w.u16(body.length).push(body).u16(0)
}
