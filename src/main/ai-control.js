import { builtinManifest } from '@modules/builtin'
import { DEFAULT_CONTROL_CONFIG } from '@modules/mcp/shared/constants'
import { McpControlServer } from '@modules/mcp/main/control'

/** Réglages du pilotage : ceux du serveur, et `enabled` (serveur démarré, relancé au démarrage de Sulfur). */
export const DEFAULT_AI_CONTROL_SETTINGS = { ...DEFAULT_CONTROL_CONFIG, enabled: false }

/** Réglages qui imposent de redémarrer le serveur (adresse d'écoute). */
const LISTEN_KEYS = ['host', 'port', 'path']

/**
 * Pilotage de Sulfur par une IA (Model Context Protocol) : service de l'application, réglé dans
 * Paramètres → Pilotage IA, indépendant de l'activation du module MCP. Le serveur donne accès aux
 * points de tous les modules actifs et peut y injecter des défauts (voir McpControlServer).
 *
 * Réglages : section `settings` de sa configuration enregistrée (hors import / export, qui ne
 * concerne que les modules : le jeton n'en sort pas). Canaux `ai-control:state` (réglages, état du
 * serveur, défauts actifs), `setSettings`, `logs`, `clearLogs`, `preview` (modules et outils
 * proposés), `clearFaults` ; événements `ai-control:status`, `:log` et `:faults`.
 */
export function createAiControl(ctx) {
  let lastError = null
  const control = new McpControlServer({
    peers: () => ctx.peers(),
    onStatus: () => ctx.emit('status', state()),
    onLog: (entry) => ctx.emit('log', entry),
    onFaults: () => ctx.emit('status', state())
  })

  const settings = () => ({ ...DEFAULT_AI_CONTROL_SETTINGS, ...ctx.config().settings })
  const state = () => ({
    settings: settings(),
    status: control.status(),
    faults: control.activeFaults(),
    error: lastError
  })
  const running = () => control.status().running

  /** Démarre le serveur ; un échec (port occupé…) désactive le pilotage et est signalé. */
  async function start() {
    try {
      await control.start(settings())
      lastError = null
    } catch (err) {
      ctx.setConfig('settings', { ...settings(), enabled: false })
      lastError = err.message
      throw err
    }
  }

  async function setSettings(patch = {}) {
    const previous = settings()
    const next = { ...previous, ...patch }
    ctx.setConfig('settings', next)
    lastError = null
    if (!next.enabled) {
      if (running()) await control.stop()
    } else if (!running()) {
      await start()
    } else if (LISTEN_KEYS.some((key) => String(next[key]) !== String(previous[key]))) {
      await control.stop()
      await start()
    } else {
      const { token, allowWrite, allowFaults } = next
      await control.setSettings({ token, allowWrite, allowFaults })
    }
    ctx.emit('status', state())
    return state()
  }

  return {
    control,
    state,
    setSettings,
    /** Démarrage de Sulfur : serveur relancé s'il était activé (échec signalé dans l'état). */
    async resume() {
      if (settings().enabled) await start().catch((err) => ctx.log(err.message))
    }
  }
}

let service = null

/** Service "cœur" du pilotage MCP, chargé après les modules dont il utilise les points. */
export const aiControlMainModule = {
  manifest: builtinManifest({
    id: 'ai-control',
    name: 'Pilotage IA',
    description: 'Serveur MCP de pilotage de Sulfur par une IA'
  }),

  async activate(ctx) {
    service = createAiControl(ctx)
    const { control } = service
    ctx.handle('state', () => service.state())
    ctx.handle('setSettings', (patch) => service.setSettings(patch))
    ctx.handle('logs', () => control.logs())
    ctx.handle('clearLogs', () => control.clearLogs())
    ctx.handle('preview', () => ({ modules: control.modules(), faults: control.activeFaults() }))
    ctx.handle('clearFaults', async (id) => {
      await control.clearFaults(id ?? undefined)
      return service.state()
    })
    await service.resume()
  },

  async deactivate() {
    await service?.control.stop()
    service = null
  }
}
