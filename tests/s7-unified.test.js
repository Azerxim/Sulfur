import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { ensureCertificate } from '@azerxim/sulfur-sdk/main'
import { S7Server } from '@modules/s7/main/server'
import { S7Client } from '@modules/s7/main/client'
import { S7PlusClient } from '@modules/s7/main/plus/client'
import { symbolicProgram } from '@modules/s7/main/plus/endpoint'
import { S7ClientHost } from '@modules/s7/main/clientHost'
import { clientPoints } from '@modules/s7/main/points'
import { EXAMPLE_SERVER_CONFIG } from '@modules/s7/shared/constants'
import { errorOf, freePort, sleep, tempDir } from './helpers'

let tmp, certificate, server, port
const clients = []

beforeAll(async () => {
  tmp = await tempDir('s7-unified')
  certificate = await ensureCertificate(tmp.dir, 'Sulfur S7-1500')
})
afterAll(() => tmp.cleanup())
afterEach(async () => {
  while (clients.length)
    await clients
      .pop()
      .disconnect()
      .catch(() => {})
  await server?.stop()
})

/** Automate S7 d'exemple, avec S7CommPlus, plus un DB optimisé et un tableau. */
async function startServer(overrides = {}) {
  port = await freePort()
  server = new S7Server({ certificate: () => Promise.resolve(certificate) })
  await server.start({
    ...EXAMPLE_SERVER_CONFIG,
    host: '127.0.0.1',
    port,
    dbs: [...EXAMPLE_SERVER_CONFIG.dbs, { number: 3, size: 64, name: 'Hidden', optimized: true }],
    points: [
      ...EXAMPLE_SERVER_CONFIG.points.map((p) => ({ ...p, simulation: 'none' })),
      {
        id: 'levels',
        name: 'Levels',
        address: 'DB1.DBB20',
        dataType: 'Int',
        count: 4,
        initialValue: '1, 2, 3, 4',
        simulation: 'none'
      },
      { id: 'secret', name: 'Secret', address: 'DB3.DBD0', dataType: 'DInt', initialValue: 42, simulation: 'none' },
      { id: 'bad', name: 'Bad[1]', address: 'DB1.DBW40', dataType: 'Int', initialValue: 0, simulation: 'none' }
    ],
    ...overrides
  })
}

async function s7comm() {
  const c = new S7Client()
  clients.push(c)
  await c.connect({ host: '127.0.0.1', port, rack: 0, slot: 1 })
  return c
}

async function s7plus(options = {}) {
  const c = new S7PlusClient()
  clients.push(c)
  await c.connect({ host: '127.0.0.1', port, timeout: 3000, ...options })
  return c
}

describe('Un automate, deux protocoles', () => {
  it('sert les mêmes valeurs en S7comm et en S7CommPlus, sur le même port', async () => {
    await startServer()
    const plus = await s7plus()
    const classic = await s7comm()
    expect(plus.status()).toMatchObject({ connected: true, cpuState: 'run', identity: { firmware: 'V3.1' } })

    // S7CommPlus → S7comm.
    expect(await plus.writeValue('"Settings".Setpoint', '42.5')).toBe(42.5)
    expect(await classic.readValue('DB2.DBD0', 'Real')).toBe(42.5)
    expect(server.values()['s7-pt-3']).toBe(42.5)
    // S7comm → S7CommPlus.
    await classic.writeValue('DB1.DBW4', 'Int', 321)
    expect((await plus.readValue('"Process".Counter')).value).toBe(321)
    // Élément de tableau écrit en S7CommPlus : la mémoire est à jour.
    await plus.writeValue('"Process".Levels[2]', '99')
    expect(await classic.readValue('DB1.DBW24', 'Int')).toBe(99)
    expect(server.values().levels).toEqual([1, 2, 99, 4])
    // Variables API des zones I / Q / M.
    expect((await plus.readValue('Running')).value).toBe(true)

    const protocols = server
      .status()
      .connections.map((c) => c.protocol)
      .sort()
    expect(protocols).toEqual(['S7CommPlus', 'S7comm'])
  })

  it('réserve le DB optimisé à S7CommPlus et ignore les points sans symbole valide', async () => {
    await startServer()
    const classic = await s7comm()
    expect(await errorOf(() => classic.readValue('DB3.DBD0', 'DInt'))).not.toBe('OK')
    const plus = await s7plus()
    expect((await plus.readValue('"Hidden".Secret')).value).toBe(42)
    const { blocks } = await plus.browse()
    expect(blocks.map((b) => b.name)).toEqual(['Process', 'Settings', 'Hidden'])
    expect(server.logs().some((e) => e.level === 'warn' && e.message.includes('Bad[1]'))).toBe(true)
    expect(
      symbolicProgram({ dbs: [], points: [{ id: 'x', name: 'A', address: 'DB9.DBW0', dataType: 'Int' }] }).accepted
    ).toEqual([])
  })

  it('applique la protection, le mot de passe et la protection en écriture', async () => {
    await startServer({ plus: { enabled: true, protection: { level: 'read', password: 'sulfur' } } })
    const ro = await s7plus({ connection: 'ES' })
    expect(await errorOf(() => ro.writeValue('"Settings".Setpoint', '1'))).not.toBe('OK')
    const full = await s7plus({ connection: 'ES', password: 'sulfur' })
    expect(await full.writeValue('"Settings".Setpoint', '7')).toBe(7)
    // Protection en écriture de l'automate : refusée aux deux protocoles.
    server.setReadOnly(true)
    expect(await errorOf(() => full.writeValue('"Settings".Setpoint', '8'))).not.toBe('OK')
  })

  it('partage RUN / STOP et suit les points ajoutés en marche', async () => {
    await startServer()
    const plus = await s7plus()
    const classic = await s7comm()
    await plus.setCpuState('stop')
    expect(server.status().cpuState).toBe('stop')
    expect(await classic.readCpuState()).toBe('stop')
    await classic.startCpu()
    expect(server.status().cpuState).toBe('run')

    server.upsertPoint({
      id: 'new',
      name: 'Added',
      address: 'MW100',
      dataType: 'Int',
      initialValue: 5,
      simulation: 'none'
    })
    expect((await plus.readValue('Added', { refresh: true })).value).toBe(5)
  })

  it('refuse S7CommPlus une fois désactivé, S7comm continue', async () => {
    await startServer()
    const plus = await s7plus()
    await server.setPlus({ enabled: false })
    await sleep(50)
    expect(plus.status().connected).toBe(false)
    expect(await errorOf(() => s7plus())).not.toBe('OK')
    expect(server.logs().some((e) => /S7CommPlus is disabled/.test(e.message))).toBe(true)
    const classic = await s7comm()
    expect(await classic.readValue('DB1.DBW4', 'Int')).toBe(0)
  })
})

describe('Client S7 : choix du protocole', () => {
  it('bascule de S7comm à S7CommPlus et publie les surveillances des deux protocoles', async () => {
    await startServer()
    const host = new S7ClientHost()
    clients.push(host)
    await host.connect({ host: '127.0.0.1', port, rack: 0, slot: 1, pollInterval: 50 })
    expect(host.status()).toMatchObject({ connected: true, protocol: 's7comm' })
    host.classic.addWatch({ address: 'DB1.DBW4', dataType: 'Int', label: 'Counter' })

    await host.connectPlus({ host: '127.0.0.1', port, timeout: 3000, pollInterval: 50 })
    expect(host.status()).toMatchObject({ connected: true, protocol: 's7plus', plus: { connected: true } })
    expect(host.classic.socket).toBeFalsy()
    await host.plus.addWatch({ symbol: '"Settings".Setpoint', label: 'Consigne' })

    const api = clientPoints(host)
    expect(api.points().map((p) => p.name)).toEqual(['Counter (DB1.DBW4)', 'Consigne ("Settings".Setpoint)'])
    const plusWatch = host.plus.status().watches[0]
    await api.write(plusWatch.id, 12.5)
    expect(server.values()['s7-pt-3']).toBe(12.5)
    for (let i = 0; i < 40 && api.read([plusWatch.id])[plusWatch.id] !== 12.5; i++) await sleep(25)
    expect(api.read([plusWatch.id])[plusWatch.id]).toBe(12.5)

    await host.disconnect()
    expect(host.status()).toMatchObject({ connected: false, protocol: null })
  })
})
