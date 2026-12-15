// Tests du codage S7CommPlus (repris du module Siemens S7 Enhanced).
import { describe, expect, it } from 'vitest'
import { Reader, Writer, readValue, writeValue } from '@modules/s7/main/plus/protocol/codec'
import { readObject, writeObject } from '@modules/s7/main/plus/protocol/objects'
import { MessageReader, s7Frames, FRAGMENT_SIZE } from '@modules/s7/main/plus/protocol/transport'
import { OFFSET_INFO } from '@modules/s7/main/plus/protocol/ids'
import { fromWire, toWire } from '@modules/s7/main/plus/values'

const bytes = (w) => [...w.buffer()]
const roundTrip = (pv) => readValue(new Reader(writeValue(new Writer(), pv).buffer()))

describe('Entiers VLQ', () => {
  it('code les entiers non signés comme les CPU', () => {
    expect(bytes(new Writer().vlq(0))).toEqual([0x00])
    expect(bytes(new Writer().vlq(0x7f))).toEqual([0x7f])
    expect(bytes(new Writer().vlq(0x80))).toEqual([0x81, 0x00])
    expect(bytes(new Writer().vlq(0x8a0e0001))).toEqual([0x88, 0xd0, 0xb8, 0x80, 0x01])
    expect(bytes(new Writer().vlq(0xffffffff))).toEqual([0x8f, 0xff, 0xff, 0xff, 0x7f])
  })

  it('code les entiers signés en complément à deux', () => {
    expect(bytes(new Writer().vlqSigned(-1))).toEqual([0x7f])
    expect(bytes(new Writer().vlqSigned(63))).toEqual([0x3f])
    expect(bytes(new Writer().vlqSigned(64))).toEqual([0x80, 0x40])
    expect(bytes(new Writer().vlqSigned(-64))).toEqual([0x40])
    expect(bytes(new Writer().vlqSigned(-65))).toEqual([0xff, 0x3f])
  })

  it('relit toutes les plages, 64 bits compris', () => {
    for (const v of [0, 1, 127, 128, 16383, 16384, 2 ** 31, 0xffffffff]) {
      expect(new Reader(new Writer().vlq(v).buffer()).vlq()).toBe(v)
    }
    for (const v of [0, -1, 63, 64, -64, -65, 2 ** 31 - 1, -(2 ** 31)]) {
      expect(new Reader(new Writer().vlqSigned(v).buffer()).vlqSigned()).toBe(v)
    }
    for (const v of [0n, 1n, (1n << 56n) - 1n, 1n << 56n, (1n << 64n) - 1n]) {
      expect(new Reader(new Writer().vlq64(v).buffer()).vlq64()).toBe(v)
    }
    for (const v of [0n, -1n, (1n << 55n) - 1n, -(1n << 55n), 1n << 55n, (1n << 63n) - 1n, -(1n << 63n)]) {
      expect(new Reader(new Writer().vlqSigned64(v).buffer()).vlqSigned64()).toBe(v)
    }
    expect(new Writer().vlq64((1n << 64n) - 1n).buffer()).toHaveLength(9)
  })
})

describe('Valeurs', () => {
  it('code et relit chaque type', () => {
    const values = [
      { type: 'Null' },
      { type: 'Bool', value: true },
      { type: 'USInt', value: 200 },
      { type: 'SInt', value: -100 },
      { type: 'UInt', value: 65000 },
      { type: 'Int', value: -30000 },
      { type: 'UDInt', value: 4_000_000_000 },
      { type: 'DInt', value: -2_000_000_000 },
      { type: 'ULInt', value: 18_000_000_000_000_000_000n },
      { type: 'LInt', value: -9_000_000_000_000_000_000n },
      { type: 'Byte', value: 0xab },
      { type: 'Word', value: 0xabcd },
      { type: 'DWord', value: 0xdeadbeef },
      { type: 'LWord', value: 0x0123456789abcdefn },
      { type: 'Real', value: 1.5 },
      { type: 'LReal', value: Math.PI },
      { type: 'Timestamp', value: 1_700_000_000_000_000n },
      { type: 'Timespan', value: -5_000_000_000n },
      { type: 'RID', value: 0x92000001 },
      { type: 'AID', value: 2550 },
      { type: 'WString', value: 'Température °C' },
      { type: 'Int', array: true, value: [1, -2, 3] },
      { type: 'UDInt', addressArray: true, value: [1842] },
      {
        type: 'DInt',
        sparse: true,
        value: [
          [1, -5],
          [7, 9]
        ]
      }
    ]
    for (const pv of values) expect(roundTrip(pv)).toEqual(pv)
    expect(roundTrip({ type: 'Blob', rootId: 0, value: Buffer.from([1, 2, 3]) })).toMatchObject({
      type: 'Blob',
      rootId: 0,
      value: Buffer.from([1, 2, 3])
    })
  })

  it('code les structures et les structures empaquetées', () => {
    const struct = {
      type: 'Struct',
      id: 314,
      elements: [[319, { type: 'WString', value: '1;6ES7 516-3AN02-0AB0;V3.1' }]]
    }
    expect(roundTrip(struct)).toEqual(struct)
    const packed = {
      type: 'Struct',
      id: 0x02000043,
      packed: { timestamp: 5n, transportFlags: 2, bytes: Buffer.from([1, 2]) }
    }
    expect(roundTrip(packed)).toEqual(packed)
  })

  it('convertit les types API', () => {
    const cases = [
      ['Real', 12.5, {}],
      ['LInt', '-9000000000000000000', {}],
      ['Char', 'A', {}],
      ['WChar', 'é', {}],
      ['String', 'Hello', { length: 10 }],
      ['WString', 'Grüße', { length: 10 }],
      ['Date', '2024-02-29', {}],
      ['TimeOfDay', '13:45:30.250', {}],
      ['Time', -1500, {}],
      ['Int', [1, 2, 3], { count: 3 }],
      ['Bool', [true, false, true], { count: 3 }]
    ]
    for (const [type, value, options] of cases) {
      const pv = roundTrip(toWire(type, value, options))
      expect(fromWire(type, pv, options)).toEqual(value)
    }
    expect(toWire('Bool', [true], { count: 1 }).value).toHaveLength(8)
    expect(toWire('String', 'ab', { length: 4 }).value).toEqual([4, 2, 97, 98, 0, 0])
  })
})

describe('Objets et trames', () => {
  it('code un objet avec ses listes de types et de noms', () => {
    const obj = {
      rid: 0x92000001,
      classId: 511,
      classFlags: 0,
      attributeId: 0,
      attributes: new Map([[233, { type: 'WString', value: 'Process' }]]),
      objects: [
        { rid: 1, classId: 2, classFlags: 0, attributeId: 0, attributes: new Map(), objects: [], relations: [] }
      ],
      relations: [[5, 0x1234]],
      vartypes: [
        {
          lid: 10,
          symbolCrc: 1,
          softType: 8,
          attributes: OFFSET_INFO.STD << 12,
          bitOffsetInfo: 0,
          offset: { optimized: 0, nonOptimized: 4 }
        },
        {
          lid: 11,
          symbolCrc: 2,
          softType: 19,
          attributes: OFFSET_INFO.STRING << 12,
          bitOffsetInfo: 0,
          offset: { info1: 20, info2: 22, optimized: 4, nonOptimized: 8, maxLength: 20 }
        },
        {
          lid: 12,
          symbolCrc: 3,
          softType: 5,
          attributes: OFFSET_INFO.ARRAY_1DIM << 12,
          bitOffsetInfo: 0,
          offset: { info1: 0, info2: 0, optimized: 26, nonOptimized: 30, lowerBound: -2, count: 5 }
        },
        {
          lid: 13,
          symbolCrc: 4,
          softType: 17,
          attributes: OFFSET_INFO.STRUCT << 12,
          bitOffsetInfo: 0,
          offset: { info1: 0, info2: 0, optimized: 40, nonOptimized: 40, relationId: 0x93000001 }
        }
      ],
      varnames: ['Temperature', 'Name', 'Levels', 'Motor']
    }
    const back = readObject(new Reader(writeObject(new Writer(), obj).buffer()))
    expect(back).toEqual(obj)
  })

  it('découpe et réassemble les messages longs', () => {
    const data = Buffer.alloc(FRAGMENT_SIZE * 2 + 10, 7)
    const frames = s7Frames(2, data)
    expect(frames).toHaveLength(3)
    const reader = new MessageReader()
    const stream = Buffer.concat(frames)
    const messages = [...reader.push(stream.subarray(0, 100)), ...reader.push(stream.subarray(100))]
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({ version: 2 })
    expect(messages[0].data.equals(data)).toBe(true)
  })
})
