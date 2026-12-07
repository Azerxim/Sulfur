import { app, BrowserWindow, dialog } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import { connectOptions, normalizeTargets } from '../shared/connections'
import { PLCSIM_MODULE } from '../shared/constants'
import { t } from '../shared/i18n'
import '../shared/locales'
import { PlcsimManager } from './manager'
import { createPointsApi } from './points'
import bridgeScript from './bridge.ps1?raw'

let manager = null

const window = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
const CSV_FILTERS = [{ name: 'CSV', extensions: ['csv', 'txt'] }]

/**
 * Partie "main" du module PLCSim Advanced (Windows uniquement). Canaux : `plcsim:*`.
 * L'API Simulation Runtime (assembly .NET Framework) est appelée par un pont Windows PowerShell.
 */
export const plcsimMainModule = {
  manifest: PLCSIM_MODULE,

  activate(ctx) {
    manager = new PlcsimManager({
      dataDir: ctx.dataDir,
      scriptSource: bridgeScript,
      onStatus: (status) => ctx.emit('status', status),
      onData: (data) => ctx.emit('data', data),
      onWatches: (watches) => ctx.setConfig('watches', watches)
    })
    const settings = ctx.config().settings ?? {}
    manager.restoreWatches(ctx.config().watches)
    if (Number(ctx.config().pollInterval) >= 100) manager.pollInterval = Number(ctx.config().pollInterval)

    ctx.expose(createPointsApi({ manager }))

    ctx.handle('status', () => manager.status())
    ctx.handle('connect', (options) => manager.connect(options))
    ctx.handle('disconnect', (id) => manager.disconnect(id))
    ctx.handle('createInstance', (options) => manager.createInstance(options))
    ctx.handle('operate', (name, operation) => manager.operate(name, operation))
    ctx.handle('setIp', (name, suite) => manager.setIp(name, suite))
    ctx.handle('tags', (name, options) => manager.tags(name, options))
    ctx.handle('addWatch', (item) => manager.addWatch(item))
    ctx.handle('addWatches', (items) => manager.addWatches(items))
    ctx.handle('removeWatch', (id) => manager.removeWatch(id))
    ctx.handle('removeWatches', (ids) => manager.removeWatches(ids))
    ctx.handle('bulkRead', (name, items) => manager.bulkRead(name, items))
    ctx.handle('bulkWrite', (name, options) => manager.bulkWrite(name, options))
    ctx.handle('bulkUndo', () => manager.bulkUndo())

    // Export CSV dans un fichier choisi par l'utilisateur (BOM : Excel lit alors l'UTF-8) ; null si annulé.
    ctx.handle('exportCsv', async (name, content) => {
      const { canceled, filePath } = await dialog.showSaveDialog(window(), {
        title: t('plcsim.bulk.csv.exportTitle'),
        defaultPath: path.join(app.getPath('documents'), String(name || 'tags.csv')),
        filters: CSV_FILTERS
      })
      if (canceled || !filePath) return null
      await fs.writeFile(filePath, `\uFEFF${content}`, 'utf8')
      return { filePath }
    })
    // Fichier CSV à importer : { name, content } ou null si annulé.
    ctx.handle('importCsv', async () => {
      const { canceled, filePaths } = await dialog.showOpenDialog(window(), {
        title: t('plcsim.bulk.csv.importTitle'),
        filters: CSV_FILTERS,
        properties: ['openFile']
      })
      if (canceled || !filePaths?.length) return null
      return { name: path.basename(filePaths[0]), content: await fs.readFile(filePaths[0], 'utf8') }
    })
    ctx.handle('writeWatch', (id, value) => manager.writeWatch(id, value))
    ctx.handle('setPollInterval', (ms) => {
      const status = manager.setPollInterval(ms)
      ctx.setConfig('pollInterval', status.pollInterval)
      return status
    })

    // Connexions au démarrage (ce PC et PC distants), sans retarder le chargement des autres modules.
    if (process.platform === 'win32') {
      for (const target of normalizeTargets(settings).filter((x) => x.autoConnect)) {
        manager
          .connect(connectOptions(target, settings.apiPath))
          .catch((err) => ctx.log('connexion automatique impossible :', target.host || 'local', err.message))
      }
    }
  },

  /** Connecté à l'API (les instances continuent de tourner dans PLCSim Advanced après la déconnexion). */
  busy() {
    return !!manager?.status().connected
  },

  async deactivate() {
    await manager?.disconnect().catch(() => {})
  }
}
