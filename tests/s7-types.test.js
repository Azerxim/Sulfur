import { afterEach, describe, expect, it } from 'vitest'
import { S7Server } from '@modules/s7/main/server'
import { S7Client } from '@modules/s7/main/client'
import { resolveAddress } from '@modules/s7/shared/address'
import { decodeValue, encodeValue, parseInput, parseValue, readPoint, writePointValue } from '@modules/s7/shared/codec'
import { EXAMPLE_SERVER_CONFIG } from '@modules/s7/shared/constants'
import { errorOf, freePort } from './helpers'

const hex = (bytes) => Buffer.from(bytes).toString('hex')

describe('Types de données S7 (disposition standard, communs avec S7CommPlus)', () => {
  it('code chaque nouveau type comme une CPU (big-endian)', () => {
    expect(hex(encodeValue(-2, 'LInt'))).toBe('fffffffffffffffe')
    expect(hex(encodeValue('18446744073709551615', 'ULInt'))).toBe('ffffffffffffffff')
    expect(decodeValue(encodeValue('18446744073709551615', 'ULInt'), 'ULInt')).toBe('18446744073709551615')
    expect(hex(encodeValue('0x1122334455667788', 'LWord'))).toBe('1122334455667788')
    expect(hex(encodeValue('é', 'WChar'))).toBe('00e9')
    expect(hex(encodeValue('Aé', 'WString', 4))).toBe('000400020041' + '00e9' + '00000000')
    expect(decodeValue(encodeValue('Recette été', 'WString', 64), 'WString', { length: 64 })).toBe('Recette été')
    expect(hex(encodeValue(-1500, 'Time'))).toBe('fffffa24')
    expect(hex(encodeValue('1990-01-02', 'Date'))).toBe('0001')
    expect(decodeValue(encodeValue('2026-12-15', 'Date'), 'Date')).toBe('2026-12-15')
    expect(hex(encodeValue('01:00:00', 'TimeOfDay'))).toBe('0036ee80')
    expect(decodeValue(encodeValue('23:59:59.999', 'TimeOfDay'), 'TimeOfDay')).toBe('23:59:59.999')
    expect(decodeValue(encodeValue(1_000_000_000, 'LTime'), 'LTime')).toBe(1_000_000_000)
  })

  it('borne les entiers, refuse les dates et heures invalides', () => {
    expect(parseInput('99999999999999999999999', 'LInt')).toBe('9223372036854775807')
    expect(parseInput(-5, 'ULInt')).toBe(0)
    expect(parseInput(12.6, 'LInt')).toBe(13)
    expect(await_(() => parseInput('2026-02-30', 'Date'))).toMatch(/Date/)
    expect(await_(() => parseInput('25:00', 'TimeOfDay'))).toMatch(/TimeOfDay/)
    expect(parseInput('7:05', 'TimeOfDay')).toBe('07:05:00.000')
  })

  it('range les tableaux, les booléens bit à bit', () => {
    const mem = new Uint8Array(8)
    const ints = resolveAddress('DB1.DBB0', 'Int', undefined, 3)
    expect(ints.size).toBe(6)
    writePointValue(mem, ints, parseValue('1, -2, 300', 'Int', 3))
    expect(hex(mem.subarray(0, 6))).toBe('0001fffe012c')
    expect(readPoint(mem, ints)).toEqual([1, -2, 300])
    // 4 booléens à partir du bit 6 : à cheval sur deux octets.
    const bools = resolveAddress('DB1.DBX6.6', 'Bool', undefined, 4)
    expect(bools.size).toBe(2)
    writePointValue(mem, bools, [true, false, true, true])
    expect([mem[6], mem[7]]).toEqual([0b0100_0000, 0b0000_0011])
    expect(readPoint(mem, bools)).toEqual([true, false, true, true])
    expect(parseValue('5', 'Int', 3)).toEqual([5, 0, 0])
    expect(() => resolveAddress('DB1.DBB0', 'Int', undefined, 1001)).toThrow(/0 and 1000/)
  })
})

/** Message d'erreur d'une fonction synchrone, ou 'OK'. */
function await_(fn) {
  try {
    fn()
    return 'OK'
  } catch (err) {
    return err.message
  }
}

describe('Automate S7 : nouveaux types et tableaux', () => {
  let server
  let client
  afterEach(async () => {
    await client?.disconnect()
    await server?.stop()
  })

  it('sert les nouveaux types et les tableaux aux clients S7comm', async () => {
    const port = await freePort()
    server = new S7Server()
    await server.start({
      ...EXAMPLE_SERVER_CONFIG,
      host: '127.0.0.1',
      port,
      dbs: [{ number: 3, size: 128, name: 'Types' }],
      points: [
        {
          id: 'lint',
          name: 'Big',
          address: 'DB3.DBB0',
          dataType: 'LInt',
          initialValue: '-9000000000',
          simulation: 'none'
        },
        {
          id: 'ws',
          name: 'Recipe',
          address: 'DB3.DBB8',
          dataType: 'WString',
          length: 16,
          initialValue: 'Été',
          simulation: 'none'
        },
        {
          id: 'date',
          name: 'Day',
          address: 'DB3.DBB44',
          dataType: 'Date',
          initialValue: '2026-12-15',
          simulation: 'none'
        },
        {
          id: 'arr',
          name: 'Levels',
          address: 'DB3.DBB46',
          dataType: 'Int',
          count: 4,
          initialValue: '10, 20, 30, 40',
          simulation: 'none'
        }
      ]
    })
    expect(server.values()).toMatchObject({ lint: -9000000000, ws: 'Été', date: '2026-12-15', arr: [10, 20, 30, 40] })

    client = new S7Client()
    await client.connect({ host: '127.0.0.1', port, rack: 0, slot: 1 })
    expect(await client.readValue('DB3.DBB0', 'LInt')).toBe(-9000000000)
    expect(await client.readValue('DB3.DBB44', 'Date')).toBe('2026-12-15')
    expect(await client.readValue('DB3.DBW48', 'Int')).toBe(20)
    // Écriture d'un élément par S7comm : le tableau du point est relu.
    await client.writeValue('DB3.DBW50', 'Int', -7)
    expect(server.values().arr).toEqual([10, 20, -7, 40])
    expect(server.setValue('arr', '1;2;3;4')).toEqual([1, 2, 3, 4])
    expect(await client.readValue('DB3.DBW52', 'Int')).toBe(4)
    expect(await errorOf(() => server.setValue('date', '2026-13-01'))).toMatch(/Date/)
  })
})
