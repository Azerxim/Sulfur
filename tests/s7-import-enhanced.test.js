import 'reflect-metadata'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ensureCertificate } from '@azerxim/sulfur-sdk/main'
import { S7Server } from '@modules/s7/main/server'
import { S7Client } from '@modules/s7/main/client'
import { S7PlusClient } from '@modules/s7/main/plus/client'
import { IMPORT_MARKER, importEnhanced, serverFromEnhanced } from '@modules/s7/main/importEnhanced'
import { DEFAULT_SERVER_CONFIG as ENHANCED_SERVER } from '@modules/s7/shared/plus/constants'
import { errorOf, freePort, tempDir } from './helpers'

let tmp, certificate
beforeAll(async () => {
  tmp = await tempDir('s7-import')
  certificate = await ensureCertificate(tmp.dir, 'Sulfur S7-1500')
})
afterAll(() => tmp.cleanup())

/** Configuration du module externe 0.2 : un automate (exemple) et un client avec une surveillance. */
const enhanced = {
  instances: [
    { id: 'server-a1', role: 'server', name: 'Ligne 1' },
    { id: 'client-b2', role: 'client', name: 'Client 1' }
  ],
  'server:server-a1': { ...ENHANCED_SERVER, protection: { level: 'read', password: 'sulfur' } },
  'client:client-b2': { host: '10.0.0.5', port: 102, connection: 'HMI', password: 'secret' },
  'clientRequest:client-b2': { symbol: '"Process".Temperature' },
  'watches:client-b2': [{ id: 'w1', symbol: '"Process".Counter', dataType: 'DInt', label: 'Compteur' }]
}

describe('Reprise des réglages de Siemens S7 Enhanced', () => {
  it('crée les instances S7 équivalentes, une seule fois', () => {
    const current = { instances: [{ id: 'server-x', role: 'server', name: 'Automate 1' }] }
    const { sections, summary } = importEnhanced(enhanced, current)
    expect(summary).toEqual({ servers: 1, clients: 1 })
    expect(sections.instances.map((i) => [i.role, i.name])).toEqual([
      ['server', 'Automate 1'],
      ['server', 'Ligne 1 (S7CommPlus)'],
      ['client', 'Client 1 (S7CommPlus)']
    ])
    const client = sections.instances[2].id
    expect(sections[`clientProtocol:${client}`]).toBe('s7plus')
    // Le mot de passe de la CPU n'est jamais repris.
    expect(sections[`plusClient:${client}`]).toMatchObject({ host: '10.0.0.5', port: 102, password: '' })
    expect(sections[`plusWatches:${client}`]).toEqual(enhanced['watches:client-b2'])
    expect(importEnhanced(enhanced, { ...current, [IMPORT_MARKER]: sections[IMPORT_MARKER] })).toBeNull()
    // Version 0.1 : automate et client uniques.
    const legacy = importEnhanced({ server: { port: 1102 }, client: { host: 'plc' } }, {})
    expect(legacy.summary).toEqual({ servers: 1, clients: 1 })
  })

  it('place les variables selon la disposition standard', () => {
    const config = serverFromEnhanced(ENHANCED_SERVER)
    const at = Object.fromEntries(config.points.map((p) => [p.name, p.address]))
    expect(at).toMatchObject({
      Temperature: 'DB1.DBB0',
      Counter: 'DB1.DBB4',
      'Motor.Running': 'DB1.DBX8.0',
      'Motor.Speed': 'DB1.DBB10',
      Levels: 'DB1.DBB18',
      Setpoint: 'DB2.DBB0',
      Recipe: 'DB2.DBB4',
      Start_Button: 'I0.0',
      Cycle_Count: 'MB0'
    })
    expect(config.dbs).toEqual([
      { number: 1, name: 'Process', size: 34, optimized: true },
      { number: 2, name: 'Settings', size: 136, optimized: true }
    ])
    expect(config.plus).toEqual({ enabled: true, protection: { level: 'full', password: '' } })
  })

  it('sert en S7CommPlus les mêmes symboles qu’avant la reprise', async () => {
    const config = importEnhanced({ ...enhanced, 'server:server-a1': ENHANCED_SERVER }, {}).sections
    const serverConfig = config[Object.keys(config).find((k) => k.startsWith('server:'))]
    const port = await freePort()
    const server = new S7Server({ certificate: () => Promise.resolve(certificate) })
    const plus = new S7PlusClient()
    const classic = new S7Client()
    try {
      await server.start({
        ...serverConfig,
        host: '127.0.0.1',
        port,
        points: serverConfig.points.map((p) => ({ ...p, simulation: 'none' }))
      })
      expect(server.logs().filter((e) => e.level === 'warn')).toEqual([])
      await plus.connect({ host: '127.0.0.1', port, timeout: 3000 })
      expect((await plus.readValue('"Process".Temperature')).value).toBe(20)
      expect((await plus.readValue('"Process".Levels')).value).toEqual([10, 20, 30, 40, 50, 60, 70, 80])
      expect((await plus.readValue('"Process".Levels[3]')).value).toBe(40)
      expect((await plus.readValue('"Process".Motor.Running')).value).toBe(true)
      expect((await plus.readValue('"Settings".Recipe')).value).toBe('Default')
      expect((await plus.readValue('Start_Button')).value).toBe(false)
      expect(await plus.writeValue('"Settings".Recipe', 'Recette été')).toBe('Recette été')
      expect(server.values()['s7e-var-7']).toBe('Recette été')
      // Blocs optimisés, comme dans le module externe : refusés en S7comm.
      await classic.connect({ host: '127.0.0.1', port, rack: 0, slot: 1 })
      expect(await errorOf(() => classic.readValue('DB1.DBD0', 'Real'))).not.toBe('OK')
    } finally {
      await plus.disconnect()
      await classic.disconnect()
      await server.stop()
    }
  })
})
