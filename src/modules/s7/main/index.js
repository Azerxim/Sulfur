import { instanceSection, migrateToInstances, withDefaults } from '@azerxim/sulfur-sdk'
import { defineInstances, ensureCertificate } from '@azerxim/sulfur-sdk/main'
import fs from 'fs'
import path from 'path'
import { importEnhanced } from './importEnhanced'
import { DEFAULT_CLIENT_CONFIG, DEFAULT_SERVER_CONFIG, S7_MODULE } from '../shared/constants'
import '../shared/locales'
import { t } from '../shared/i18n'
import { S7Server } from './server'
import { S7ClientHost } from './clientHost'
import { DEFAULT_CLIENT_CONFIG as DEFAULT_PLUS_CLIENT_CONFIG } from '../shared/plus/constants'
import { createPointsApi } from './points'

/** Instances uniques d'une version antérieure, converties en instances (« Serveur 1 »…). */
const migrateConfig = (config) =>
  migrateToInstances(config, {
    server: { sections: ['server'], name: `${t('s7.tabs.server')} 1` },
    client: { sections: ['client', 'clientRequest', 'watches'], name: `${t('ui.client')} 1` }
  })

let instances = null

/**
 * Reprise, une seule fois, des réglages du module externe « Siemens S7 Enhanced » (S7CommPlus),
 * désormais intégré : `<userData>/modules/s7-enhanced/config.json`, voir importEnhanced.js.
 */
function importEnhancedSettings(ctx) {
  let old
  try {
    old = JSON.parse(fs.readFileSync(path.join(ctx.dataDir, '..', 's7-enhanced', 'config.json'), 'utf8'))
  } catch {
    return
  }
  const result = importEnhanced(old, ctx.config())
  if (!result) return
  for (const [section, value] of Object.entries(result.sections)) ctx.setConfig(section, value)
  ctx.logger.info(t('s7.plus.imported', result.summary))
}

/**
 * Partie "main" du module Siemens S7 : automates simulés et clients en nombre libre (aucun par défaut, voir
 * `defineInstances` du SDK). Canaux : `s7:instances:*`, `s7:server:*` et `s7:client:*` (identifiant de l'instance en
 * premier argument).
 */
export const s7MainModule = {
  manifest: S7_MODULE,

  migrateConfig,

  activate(ctx) {
    importEnhancedSettings(ctx)

    // Certificat TLS des CPU simulées (S7CommPlus), conservé dans le dossier de données du module.
    const certificate = () => ensureCertificate(path.join(ctx.dataDir, 'pki'), 'Sulfur S7-1500')

    instances = defineInstances(ctx, {
      server: {
        label: () => t('s7.tabs.server'),
        create: (_instance, { emit }) =>
          new S7Server({
            certificate,
            onStatus: (status) => emit('status', status),
            onValues: (values) => emit('values', values),
            onLog: (entry) => emit('log', entry)
          }),
        busy: (server) => server.status().running,
        dispose: (server) => server.stop(),
        start: (server, saved) => server.start(withDefaults(DEFAULT_SERVER_CONFIG, saved())),
        stop: (server) => server.stop()
      },
      client: {
        label: () => t('ui.client'),
        // Client à deux protocoles (voir clientHost.js). Surveillances enregistrées par client et par
        // protocole (sections `watches:<id>` et `plusWatches:<id>`), restaurées au démarrage.
        create(instance, { emit }) {
          const watches = instanceSection('watches', instance.id)
          const plusWatches = instanceSection('plusWatches', instance.id)
          const client = new S7ClientHost({
            onStatus: (status) => emit('status', status),
            onData: (data) => emit('data', data),
            onPlusData: (data) => emit('plusData', data),
            onWatches: (list) => ctx.setConfig(watches, list),
            onPlusWatches: (list) => ctx.setConfig(plusWatches, list)
          })
          client.classic.restoreWatches(ctx.config()[watches])
          client.plus.restoreWatches(ctx.config()[plusWatches])
          return client
        },
        busy: (client) => client.status().connected,
        dispose: (client) => client.disconnect(),
        // Protocole enregistré (section `clientProtocol:<id>`). Le mot de passe d'une CPU S7CommPlus
        // n'étant jamais enregistré, seule une CPU sans mot de passe s'ouvre ainsi.
        start: (client, saved) =>
          saved('clientProtocol') === 's7plus'
            ? client.connectPlus(withDefaults(DEFAULT_PLUS_CLIENT_CONFIG, saved('plusClient')))
            : client.connect(withDefaults(DEFAULT_CLIENT_CONFIG, saved())),
        stop: (client) => client.disconnect()
      }
    })

    ctx.expose(createPointsApi({ instances, savedConfig: ctx.config }))
    instances.handle('server', 'start', (server, config) => server.start(config))
    instances.handle('server', 'stop', (server) => server.stop())
    instances.handle('server', 'values', (server) => server.values())
    instances.handle('server', 'logs', (server) => server.logs())
    instances.handle('server', 'clearLogs', (server) => server.clearLogs())
    instances.handle('server', 'upsertPoint', (server, def) => server.upsertPoint(def))
    instances.handle('server', 'removePoint', (server, id) => server.removePoint(id))
    instances.handle('server', 'setValue', (server, id, value) => server.setValue(id, value))
    instances.handle('server', 'setCpuState', (server, state) => server.setCpuState(state))
    instances.handle('server', 'setUpdateRate', (server, rate) => server.setUpdateRate(rate))
    instances.handle('server', 'setReadOnly', (server, readOnly) => server.setReadOnly(readOnly))
    instances.handle('server', 'setPlus', (server, settings) => server.setPlus(settings))
    instances.handle('server', 'memory', (server, area, db, start, count) => server.readMemory(area, db, start, count))
    instances.handle('server', 'writeMemory', (server, area, db, offset, value) =>
      server.writeMemory(area, db, offset, value)
    )
    instances.handle('client', 'connect', (client, config) => client.connect(config))
    instances.handle('client', 'disconnect', (client) => client.disconnect())
    instances.handle('client', 'readValue', (client, address, dataType, length) =>
      client.classic.readValue(address, dataType, length)
    )
    instances.handle('client', 'writeValue', (client, address, dataType, value, length) =>
      client.classic.writeValue(address, dataType, value, length)
    )
    instances.handle('client', 'readArea', (client, area, db, start, count) =>
      client.classic.readArea(area, db, start, count)
    )
    instances.handle('client', 'writeArea', (client, area, db, start, bytes) =>
      client.classic.writeArea(area, db, start, bytes)
    )
    instances.handle('client', 'identify', async (client) => {
      const identity = await client.classic.readIdentity()
      await client.classic.readCpuState().catch(() => null)
      return identity
    })
    instances.handle('client', 'cpuState', (client) => client.classic.readCpuState())
    instances.handle('client', 'stopCpu', (client) => client.classic.stopCpu())
    instances.handle('client', 'startCpu', (client, mode) => client.classic.startCpu(mode))
    instances.handle('client', 'addWatch', (client, item) => client.classic.addWatch(item))
    instances.handle('client', 'removeWatch', (client, id) => client.classic.removeWatch(id))
    instances.handle('client', 'setPollInterval', (client, ms) => client.classic.setPollInterval(ms))
    // S7CommPlus : canaux `client:plus*` (mêmes actions que le client S7CommPlus).
    instances.handle('client', 'plusConnect', (client, config) => client.connectPlus(config))
    instances.handle('client', 'plusBrowse', (client, refresh) => client.plus.browse({ refresh }))
    instances.handle('client', 'plusMembers', (client, tiRid) => client.plus.members(tiRid))
    instances.handle('client', 'plusReadValue', (client, symbol) => client.plus.readValue(symbol))
    instances.handle('client', 'plusWriteValue', (client, symbol, value) => client.plus.writeValue(symbol, value))
    instances.handle('client', 'plusCpuState', (client) => client.plus.readCpuState())
    instances.handle('client', 'plusSetCpuState', (client, state) => client.plus.setCpuState(state))
    instances.handle('client', 'plusAddWatch', (client, item) => client.plus.addWatch(item))
    instances.handle('client', 'plusRemoveWatch', (client, id) => client.plus.removeWatch(id))
    instances.handle('client', 'plusSetPollInterval', (client, ms) => client.plus.setPollInterval(ms))
  },

  /** Au moins un automate simulé démarré ou un client connecté. */
  busy() {
    return !!instances?.busy()
  },

  async deactivate() {
    await instances?.dispose()
    instances = null
  }
}
