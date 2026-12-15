// Client et automate S7CommPlus de bout en bout (repris du module Siemens S7 Enhanced).
import fs from 'fs/promises'
import net from 'net'
import os from 'os'
import path from 'path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import 'reflect-metadata'
import { ensureCertificate } from '@azerxim/sulfur-sdk/main'
import { S7PlusServer } from '@modules/s7/main/plus/server'
import { S7PlusClient, legitimationMethod, parseIdentity } from '@modules/s7/main/plus/client'
import { DEFAULT_SERVER_CONFIG, ITEM_ERRORS } from '@modules/s7/shared/plus/constants'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const errorOf = async (fn) => {
  try {
    await fn()
    return 'OK'
  } catch (err) {
    return err.message
  }
}
const freePort = () =>
  new Promise((resolve) => {
    const srv = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })

let pki
let certificate
let server
let client
let port

beforeAll(async () => {
  pki = await fs.mkdtemp(path.join(os.tmpdir(), 's7e-'))
  certificate = await ensureCertificate(pki, 'Sulfur S7-1500')
})

afterAll(async () => {
  await fs.rm(pki, { recursive: true, force: true })
})

async function startServer(overrides = {}) {
  port = await freePort()
  server = new S7PlusServer({ certificate: async () => certificate })
  await server.start({ ...DEFAULT_SERVER_CONFIG, host: '127.0.0.1', port, ...overrides })
  return server
}

async function connect(options = {}) {
  client = new S7PlusClient()
  await client.connect({ host: '127.0.0.1', port, timeout: 3000, ...options })
  return client
}

afterEach(async () => {
  await client?.disconnect().catch(() => {})
  await server?.stop().catch(() => {})
  client = null
  server = null
})

describe('Session S7CommPlus', () => {
  it('se connecte en TLS 1.3 et identifie la CPU', async () => {
    await startServer()
    const c = await connect()
    const status = c.status()
    expect(status.connected).toBe(true)
    expect(status.tls).toMatchObject({ protocol: 'TLSv1.3', thumbprint: certificate.info.thumbprint })
    expect(status.identity).toMatchObject({ orderCode: '6ES7 516-3AN02-0AB0', firmware: 'V3.1' })
    expect(status.accessLevel).toBe(1)
    expect(status.cpuState).toBe('run')
    expect(server.status().connections[0]).toMatchObject({
      tsap: 'SIMATIC-ROOT-HMI',
      tls: expect.stringMatching(/TLSv1\.3/)
    })
  })

  it('vérifie l’empreinte épinglée du certificat', async () => {
    await startServer()
    const message = await errorOf(() => connect({ thumbprint: 'ab'.repeat(32) }))
    expect(message).toContain(certificate.info.thumbprint)
    await connect({ thumbprint: certificate.info.thumbprint })
  })

  it('ferme la session à la déconnexion', async () => {
    await startServer()
    const c = await connect()
    await c.disconnect()
    await sleep(150)
    expect(server.status().connections).toHaveLength(0)
    expect(c.status().connected).toBe(false)
  })
})

describe('Exploration et accès symbolique', () => {
  it('liste les blocs et leurs membres', async () => {
    await startServer()
    const c = await connect()
    const { blocks, areas } = await c.browse()
    expect(blocks.map((b) => [b.number, b.name])).toEqual([
      [1, 'Process'],
      [2, 'Settings']
    ])
    expect(areas.map((a) => a.key)).toEqual(['I', 'Q', 'M'])
    const members = await c.members(blocks[0].tiRid)
    expect(members.map((m) => [m.name, m.kind, m.dataType])).toEqual([
      ['Temperature', 'var', 'Real'],
      ['Counter', 'var', 'DInt'],
      ['Motor', 'struct', null],
      ['Levels', 'array', 'Int']
    ])
    const motor = await c.members(members[2].relationId)
    expect(motor.map((m) => [m.name, m.dataType])).toEqual([
      ['Running', 'Bool'],
      ['Speed', 'LReal']
    ])
    const settings = await c.members(blocks[1].tiRid)
    expect(settings.find((m) => m.name === 'Recipe')).toMatchObject({ dataType: 'WString', maxLength: 64 })
  })

  it('lit et écrit des variables de tous les genres', async () => {
    await startServer()
    const c = await connect()
    expect(await c.writeValue('"Settings".Setpoint', '42.5')).toBe(42.5)
    expect((await c.readValue('"Settings".Setpoint')).value).toBe(42.5)
    expect(server.values()['s7e-var-6']).toBe(42.5)

    await c.writeValue('Settings.Recipe', 'Recette été')
    expect((await c.readValue('"Settings".Recipe')).value).toBe('Recette été')

    expect((await c.readValue('"Process".Levels')).value).toEqual([10, 20, 30, 40, 50, 60, 70, 80])
    await c.writeValue('"Process".Levels[3]', 99)
    expect((await c.readValue('"Process".Levels[3]')).value).toBe(99)
    await c.writeValue('"Process".Levels', '1, 2, 3')
    expect((await c.readValue('"Process".Levels')).value).toEqual([1, 2, 3, 0, 0, 0, 0, 0])

    expect(typeof (await c.readValue('"Process".Motor.Speed')).value).toBe('number')
    expect((await c.readValue('Start_Button')).value).toBe(false)
    await c.writeValue('"Start_Button"', true)
    expect(server.values()['s7e-var-8']).toBe(true)

    const read = await c.readValue('"Process".Temperature')
    expect(read.access).toBe('8A0E0001.A')
    expect(typeof (await c.readValue('8A0E0001.A')).value).toBe('number')
  })

  it('signale les symboles et les valeurs invalides', async () => {
    await startServer()
    const c = await connect()
    expect(await errorOf(() => c.readValue('"Process".Unknown'))).toMatch(/Unknown/)
    expect(await errorOf(() => c.readValue('"Nope".X'))).toMatch(/Nope/)
    expect(await errorOf(() => c.readValue('"Process".Levels[8]'))).not.toBe('OK')
    expect(await errorOf(() => c.readValue('"Process".Motor'))).not.toBe('OK')
    expect(await errorOf(() => c.writeValue('"Settings".Setpoint', 'abc'))).not.toBe('OK')
    expect(await errorOf(() => c.readValue('8A0E0001.FF'))).toContain(ITEM_ERRORS.NOT_FOUND.toString(16).toUpperCase())
  })
})

describe('Protection et état de la CPU', () => {
  const protectedConfig = (level, firmware = 'V3.1') => ({
    protection: { level, password: 'secret' },
    identity: { orderCode: '6ES7 516-3AN02-0AB0', firmware }
  })

  it('choisit la méthode d’authentification selon le firmware', () => {
    expect(legitimationMethod('1;6ES7 516-3AN02-0AB0;V3.1')).toBe('new')
    expect(legitimationMethod('1;6ES7 510-1DJ01-0AB0;V2.9')).toBe('legacy')
    expect(legitimationMethod('1;6ES7 214-1AG40-0XB0 ;V4.5')).toBe('legacy')
    expect(legitimationMethod('1;6ES7 214-1AG40-0XB0 ;V4.7')).toBe('new')
    expect(legitimationMethod('1;6ES7 212-1HG50-0XB0;V1.0')).toBe('new')
    expect(parseIdentity('1;6ES7 214-1AG40-0XB0 ;V4.5')).toMatchObject({
      orderCode: '6ES7 214-1AG40-0XB0',
      firmware: 'V4.5'
    })
  })

  it('refuse l’accès sans mot de passe et l’accorde avec (nouvelle méthode)', async () => {
    await startServer(protectedConfig('none'))
    let c = await connect()
    expect(c.status().accessLevel).toBe(4)
    expect(await errorOf(() => c.browse())).not.toBe('OK')
    await c.disconnect()

    expect(await errorOf(() => connect({ password: 'wrong' }))).not.toBe('OK')

    c = await connect({ password: 'secret' })
    expect(c.status()).toMatchObject({ accessLevel: 1, legitimated: true })
    expect((await c.readValue('"Settings".Setpoint')).value).toBe(50)
  })

  it('authentifie les firmwares antérieurs (ancienne méthode)', async () => {
    await startServer(protectedConfig('none', 'V2.9'))
    const c = await connect({ password: 'secret' })
    expect(c.status().legitimated).toBe(true)
    expect((await c.readValue('"Settings".Setpoint')).value).toBe(50)
  })

  it('applique les niveaux lecture et IHM selon la connexion', async () => {
    await startServer(protectedConfig('read'))
    let c = await connect({ connection: 'ES' })
    expect((await c.readValue('"Settings".Setpoint')).value).toBe(50)
    expect(await errorOf(() => c.writeValue('"Settings".Setpoint', 1))).toMatch(/0x53554C02/i)
    await c.disconnect()
    c = await connect({ connection: 'HMI' })
    await c.writeValue('"Settings".Setpoint', 1)
    expect(await errorOf(() => c.setCpuState('stop'))).not.toBe('OK')
  })

  it('passe la CPU en STOP puis en RUN', async () => {
    await startServer()
    const c = await connect()
    expect(await c.setCpuState('stop')).toBe('stop')
    expect(server.status().cpuState).toBe('stop')
    expect(await c.setCpuState('run')).toBe('run')
  })
})

describe('Surveillance, points et défauts', () => {
  it('injecte des erreurs forcées', async () => {
    await startServer()
    const c = await connect()
    await c.resolve('"Settings".Setpoint')
    server.setFaults([{ id: 'f', type: 'exception', params: { code: ITEM_ERRORS.HARDWARE_FAULT, scope: 'read' } }])
    expect(await errorOf(() => c.readValue('"Settings".Setpoint'))).toMatch(/0x53554C07/i)
    await c.writeValue('"Settings".Setpoint', 3)
    server.setFaults([])
    expect((await c.readValue('"Settings".Setpoint')).value).toBe(3)
  })
})
