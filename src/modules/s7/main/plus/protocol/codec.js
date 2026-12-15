/**
 * Codage binaire S7CommPlus : entiers de longueur variable (VLQ), valeurs typées (PValue).
 *
 * Les entiers à taille fixe sont big-endian (sauf dans les listes de types, little-endian). Les
 * entiers 32 et 64 bits des valeurs sont le plus souvent codés en VLQ : 7 bits par octet, bit de
 * poids fort = suite ; en 64 bits, un neuvième octet porte 8 bits entiers. Les VLQ signés sont en
 * complément à deux sur leurs 7·n bits.
 *
 * Valeur (PValue) : { type, value } avec `type` un nom de DATATYPE ; `array: true` (tableau),
 * `addressArray: true` (tableau d'adresses), `sparse: true` (tableau creux : [[clé, valeur]…]).
 * Struct : { type: 'Struct', id, elements: [[id, valeur]…] } ou, pour une structure « empaquetée »
 * (DTL…), { type: 'Struct', id, packed: { timestamp, transportFlags, bytes } }.
 * Blob : { type: 'Blob', rootId, value: Buffer }. Les entiers 64 bits sont des BigInt.
 */
import { DATATYPE, DATATYPE_NAME, VALUE_FLAGS } from './ids.js'

export class ProtocolError extends Error {}

const U56 = 1n << 56n
const S55 = 1n << 55n

// --- Écriture ------------------------------------------------------------------------------

export class Writer {
  parts = []
  length = 0

  push(buf) {
    this.parts.push(buf)
    this.length += buf.length
    return this
  }

  u8(v) {
    return this.push(Buffer.from([v & 0xff]))
  }

  i8(v) {
    const b = Buffer.alloc(1)
    b.writeInt8(v)
    return this.push(b)
  }

  u16(v) {
    const b = Buffer.alloc(2)
    b.writeUInt16BE(v & 0xffff)
    return this.push(b)
  }

  i16(v) {
    const b = Buffer.alloc(2)
    b.writeInt16BE(v)
    return this.push(b)
  }

  u16le(v) {
    const b = Buffer.alloc(2)
    b.writeUInt16LE(v & 0xffff)
    return this.push(b)
  }

  u32(v) {
    const b = Buffer.alloc(4)
    b.writeUInt32BE(v >>> 0)
    return this.push(b)
  }

  u32le(v) {
    const b = Buffer.alloc(4)
    b.writeUInt32LE(v >>> 0)
    return this.push(b)
  }

  i32le(v) {
    const b = Buffer.alloc(4)
    b.writeInt32LE(v | 0)
    return this.push(b)
  }

  u64(v) {
    const b = Buffer.alloc(8)
    b.writeBigUInt64BE(BigInt.asUintN(64, BigInt(v)))
    return this.push(b)
  }

  f32(v) {
    const b = Buffer.alloc(4)
    b.writeFloatBE(v)
    return this.push(b)
  }

  f64(v) {
    const b = Buffer.alloc(8)
    b.writeDoubleBE(v)
    return this.push(b)
  }

  bytes(buf) {
    return this.push(Buffer.from(buf))
  }

  vlq(v) {
    return this.push(encodeVlq(BigInt.asUintN(32, BigInt(v))))
  }

  vlqSigned(v) {
    return this.push(encodeSignedVlq(BigInt.asIntN(32, BigInt(v))))
  }

  vlq64(v) {
    return this.push(encodeVlq(BigInt.asUintN(64, BigInt(v))))
  }

  vlqSigned64(v) {
    return this.push(encodeSignedVlq(BigInt.asIntN(64, BigInt(v))))
  }

  buffer() {
    return Buffer.concat(this.parts, this.length)
  }
}

/** VLQ non signé : groupes de 7 bits ; au-delà de 56 bits, 8 groupes puis un octet de 8 bits. */
export function encodeVlq(value) {
  if (value >= U56) return nineBytes(value)
  let n = 1
  while (n < 8 && value >> BigInt(7 * n) > 0n) n++
  return Buffer.from(groups(value, n))
}

/** VLQ signé : plus petit nombre de groupes de 7 bits qui contient la valeur en complément à deux. */
export function encodeSignedVlq(value) {
  if (value >= S55 || value < -S55) return nineBytes(value)
  let n = 1
  while (n < 8) {
    const limit = 1n << BigInt(7 * n - 1)
    if (value >= -limit && value < limit) break
    n++
  }
  return Buffer.from(groups(value, n))
}

/** `n` groupes de 7 bits de `value` (poids fort en tête), avec le bit de suite sauf sur le dernier. */
function groups(value, n) {
  const out = []
  for (let i = n - 1; i >= 0; i--) out.push(Number((value >> BigInt(7 * i)) & 0x7fn) | (i ? 0x80 : 0))
  return out
}

/** Forme à 9 octets : 8 groupes de 7 bits, tous avec le bit de suite, puis les 8 bits de poids faible. */
function nineBytes(value) {
  const out = groups(value >> 8n, 8)
  out[7] |= 0x80
  return Buffer.from([...out, Number(value & 0xffn)])
}

// --- Lecture -------------------------------------------------------------------------------

export class Reader {
  constructor(buf, pos = 0) {
    this.buf = buf
    this.pos = pos
  }

  get remaining() {
    return this.buf.length - this.pos
  }

  need(n) {
    if (this.pos + n > this.buf.length) throw new ProtocolError('Message S7CommPlus tronqué')
  }

  peek() {
    this.need(1)
    return this.buf[this.pos]
  }

  u8() {
    this.need(1)
    return this.buf[this.pos++]
  }

  i8() {
    this.need(1)
    return this.buf.readInt8(this.pos++)
  }

  u16() {
    this.need(2)
    const v = this.buf.readUInt16BE(this.pos)
    this.pos += 2
    return v
  }

  i16() {
    this.need(2)
    const v = this.buf.readInt16BE(this.pos)
    this.pos += 2
    return v
  }

  u16le() {
    this.need(2)
    const v = this.buf.readUInt16LE(this.pos)
    this.pos += 2
    return v
  }

  u32() {
    this.need(4)
    const v = this.buf.readUInt32BE(this.pos)
    this.pos += 4
    return v
  }

  u32le() {
    this.need(4)
    const v = this.buf.readUInt32LE(this.pos)
    this.pos += 4
    return v
  }

  i32le() {
    this.need(4)
    const v = this.buf.readInt32LE(this.pos)
    this.pos += 4
    return v
  }

  u64() {
    this.need(8)
    const v = this.buf.readBigUInt64BE(this.pos)
    this.pos += 8
    return v
  }

  f32() {
    this.need(4)
    const v = this.buf.readFloatBE(this.pos)
    this.pos += 4
    return v
  }

  f64() {
    this.need(8)
    const v = this.buf.readDoubleBE(this.pos)
    this.pos += 8
    return v
  }

  bytes(n) {
    this.need(n)
    const v = Buffer.from(this.buf.subarray(this.pos, this.pos + n))
    this.pos += n
    return v
  }

  /** VLQ non signé sur 32 bits (5 octets au plus). */
  vlq() {
    let v = 0
    for (let i = 0; i < 5; i++) {
      const b = this.u8()
      v = v * 128 + (b & 0x7f)
      if (!(b & 0x80)) break
    }
    return v >>> 0
  }

  vlqSigned() {
    return Number(BigInt.asIntN(32, this.signed(5, false)))
  }

  /** VLQ non signé sur 64 bits (BigInt). */
  vlq64() {
    let v = 0n
    let cont = 0
    for (let i = 0; i < 8; i++) {
      const b = this.u8()
      v = (v << 7n) | BigInt(b & 0x7f)
      cont = b & 0x80
      if (!cont) break
    }
    if (cont) v = (v << 8n) | BigInt(this.u8())
    return BigInt.asUintN(64, v)
  }

  vlqSigned64() {
    return BigInt.asIntN(64, this.signed(8, true))
  }

  /** VLQ signé : le premier octet porte le signe (bit 0x40) ; 9e octet de 8 bits en 64 bits. */
  signed(max, ninth) {
    let v = 0n
    let cont = 0
    for (let i = 0; i < max; i++) {
      const b = this.u8()
      v = i === 0 ? BigInt(b & 0x3f) - (b & 0x40 ? 64n : 0n) : v * 128n + BigInt(b & 0x7f)
      cont = b & 0x80
      if (!cont) break
    }
    if (cont && ninth) v = v * 256n + BigInt(this.u8())
    return v
  }
}

// --- Valeurs -------------------------------------------------------------------------------

/** Écrit un élément (sans en-tête) d'une valeur de type `type`. */
function writeElement(w, type, v, rootId) {
  switch (type) {
    case 'Bool':
      return w.u8(v ? 1 : 0)
    case 'USInt':
    case 'Byte':
      return w.u8(v)
    case 'SInt':
      return w.i8(v)
    case 'UInt':
    case 'Word':
      return w.u16(v)
    case 'Int':
      return w.i16(v)
    case 'UDInt':
    case 'AID':
      return w.vlq(v)
    case 'DInt':
      return w.vlqSigned(v)
    case 'ULInt':
      return w.vlq64(v)
    case 'LInt':
    case 'Timespan':
      return w.vlqSigned64(v)
    case 'DWord':
    case 'RID':
      return w.u32(v)
    case 'LWord':
    case 'Timestamp':
      return w.u64(v)
    case 'Real':
      return w.f32(v)
    case 'LReal':
      return w.f64(v)
    case 'WString': {
      const bytes = Buffer.from(String(v), 'utf8')
      return w.vlq(bytes.length).push(bytes)
    }
    case 'Blob': {
      const bytes = Buffer.from(v ?? [])
      return w
        .vlq(rootId ?? 0)
        .vlq(bytes.length)
        .push(bytes)
    }
    default:
      throw new ProtocolError(`Type de valeur non pris en charge : ${type}`)
  }
}

function readElement(r, type) {
  switch (type) {
    case 'Bool':
      return r.u8() !== 0
    case 'USInt':
    case 'Byte':
      return r.u8()
    case 'SInt':
      return r.i8()
    case 'UInt':
    case 'Word':
      return r.u16()
    case 'Int':
      return r.i16()
    case 'UDInt':
    case 'AID':
      return r.vlq()
    case 'DInt':
      return r.vlqSigned()
    case 'ULInt':
      return r.vlq64()
    case 'LInt':
    case 'Timespan':
      return r.vlqSigned64()
    case 'DWord':
    case 'RID':
      return r.u32()
    case 'LWord':
    case 'Timestamp':
      return r.u64()
    case 'Real':
      return r.f32()
    case 'LReal':
      return r.f64()
    case 'WString':
      return r.bytes(r.vlq()).toString('utf8')
    case 'Blob': {
      const rootId = r.vlq()
      let blobType
      // Blob « typé » (valeurs associées des alarmes…) : 8 octets puis un octet de type.
      if (rootId > 1) {
        r.u64()
        blobType = r.u8()
        if (blobType !== 0x02 && blobType !== 0x03)
          throw new ProtocolError(`Blob de type ${blobType} non pris en charge`)
      }
      return { rootId, blobType, value: r.bytes(r.vlq()) }
    }
    default:
      throw new ProtocolError(`Type de valeur non pris en charge : ${type}`)
  }
}

/** Structure « empaquetée » (types système : DTL…), transmise comme une suite d'octets. */
const isPackedStruct = (id) => (id > 0x90000000 && id < 0x9fffffff) || (id > 0x02000000 && id < 0x02ffffff)
const COUNT2_PRESENT = 1 << 10

export function writeValue(w, pv) {
  const code = DATATYPE[pv.type]
  if (code === undefined) throw new ProtocolError(`Type de valeur inconnu : ${pv.type}`)
  const flags = pv.array
    ? VALUE_FLAGS.ARRAY
    : pv.addressArray
      ? VALUE_FLAGS.ADDRESS_ARRAY
      : pv.sparse
        ? VALUE_FLAGS.SPARSE_ARRAY
        : 0
  w.u8(flags).u8(code)
  if (pv.type === 'Null') return w
  if (pv.type === 'Struct') {
    if (flags) throw new ProtocolError('Tableau de structures non pris en charge')
    w.u32(pv.id)
    if (pv.packed) {
      const bytes = Buffer.from(pv.packed.bytes)
      return w
        .u64(pv.packed.timestamp ?? 0n)
        .vlq(pv.packed.transportFlags ?? 2)
        .vlq(bytes.length)
        .push(bytes)
    }
    for (const [id, element] of pv.elements ?? []) writeValue(w.vlq(id), element)
    return w.u8(0)
  }
  if (pv.sparse) {
    for (const [key, v] of pv.value) writeElement(w.vlq(key), pv.type, v)
    return w.vlq(0)
  }
  if (flags) {
    w.vlq(pv.value.length)
    for (const v of pv.value) writeElement(w, pv.type, v?.value ?? v, v?.rootId)
    return w
  }
  return writeElement(w, pv.type, pv.value, pv.rootId)
}

export function readValue(r) {
  const flags = r.u8()
  const code = r.u8()
  const type = DATATYPE_NAME[code]
  if (!type) throw new ProtocolError(`Type de valeur inconnu : 0x${code.toString(16)}`)
  if (type === 'Null') return { type }
  if (type === 'Struct') {
    const id = r.u32()
    if (isPackedStruct(id)) {
      const timestamp = r.u64()
      const transportFlags = r.vlq()
      let count = r.vlq()
      if (transportFlags & COUNT2_PRESENT) count = r.vlq()
      return { type, id, packed: { timestamp, transportFlags, bytes: r.bytes(count) } }
    }
    const elements = []
    for (let key = r.vlq(); key > 0; key = r.vlq()) elements.push([key, readValue(r)])
    return { type, id, elements }
  }
  if (flags === VALUE_FLAGS.SPARSE_ARRAY) {
    const value = []
    for (let key = r.vlq(); key > 0; key = r.vlq()) value.push([key, readElement(r, type)])
    return { type, sparse: true, value }
  }
  if (flags === VALUE_FLAGS.ARRAY || flags === VALUE_FLAGS.ADDRESS_ARRAY) {
    const count = r.vlq()
    const value = []
    for (let i = 0; i < count; i++) value.push(readElement(r, type))
    return flags === VALUE_FLAGS.ARRAY ? { type, array: true, value } : { type, addressArray: true, value }
  }
  const value = readElement(r, type)
  if (type === 'Blob') return { type, ...value }
  return { type, value }
}

/** Élément `id` d'une structure (PValue), ou undefined. */
export const structElement = (pv, id) => pv?.elements?.find(([key]) => key === id)?.[1]

/** Raccourcis de construction des valeurs. */
export const V = {
  null: () => ({ type: 'Null' }),
  bool: (value) => ({ type: 'Bool', value: !!value }),
  udint: (value) => ({ type: 'UDInt', value }),
  dint: (value) => ({ type: 'DInt', value }),
  rid: (value) => ({ type: 'RID', value }),
  aid: (value) => ({ type: 'AID', value }),
  wstring: (value) => ({ type: 'WString', value }),
  blob: (value, rootId = 0) => ({ type: 'Blob', rootId, value: Buffer.from(value) }),
  usintArray: (value) => ({ type: 'USInt', array: true, value: [...value] }),
  struct: (id, elements) => ({ type: 'Struct', id, elements })
}
