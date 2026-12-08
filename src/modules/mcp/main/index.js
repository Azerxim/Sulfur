import { withDefaults } from '@azerxim/sulfur-sdk'
import { defineInstances } from '@azerxim/sulfur-sdk/main'
import { DEFAULT_CLIENT_CONFIG, DEFAULT_SERVER_CONFIG, MCP_MODULE } from '../shared/constants'
import '../shared/locales'
import { McpSimServer } from './server'
import { McpClient } from './client'
import { createPointsApi } from './points'
import { t } from '../shared/i18n'

let instances = null

/**
 * Partie "main" du module MCP (Model Context Protocol, HTTP Streamable). Deux rôles d'instances :
 *  - `server` : serveur MCP simulé (outils, ressources, prompts configurables, défauts injectables) ;
 *  - `client` : client MCP pour tester un serveur.
 * Le pilotage de Sulfur par une IA est un service de l'application (Paramètres → Pilotage IA) qui
 * réutilise le serveur de pilotage de ce module (`./control`).
 * Canaux : `mcp:instances:*`, `mcp:<rôle>:*` (identifiant de l'instance en premier argument).
 */
export const mcpMainModule = {
  manifest: MCP_MODULE,

  activate(ctx) {
    instances = defineInstances(ctx, {
      server: {
        label: () => t('mcp.roles.server'),
        create: (_instance, { emit }) =>
          new McpSimServer({ onStatus: (status) => emit('status', status), onLog: (entry) => emit('log', entry) }),
        busy: (server) => server.status().running,
        dispose: (server) => server.stop(),
        start: (server, saved) => server.start(withDefaults(DEFAULT_SERVER_CONFIG, saved())),
        stop: (server) => server.stop()
      },
      client: {
        label: () => t('ui.client'),
        create: (_instance, { emit }) =>
          new McpClient({
            onStatus: (status) => emit('status', status),
            onExchange: (entry) => emit('exchange', entry)
          }),
        busy: (client) => client.connected,
        dispose: (client) => client.disconnect(),
        start: (client, saved) => client.connect(withDefaults(DEFAULT_CLIENT_CONFIG, saved())),
        stop: (client) => client.disconnect()
      }
    })

    ctx.expose(createPointsApi({ instances }))

    instances.handle('server', 'start', (server, config) => server.start(config))
    instances.handle('server', 'stop', (server) => server.stop())
    instances.handle('server', 'logs', (server) => server.logs())
    instances.handle('server', 'clearLogs', (server) => server.clearLogs())
    instances.handle('server', 'setCatalog', (server, patch) => server.setCatalog(patch))

    instances.handle('client', 'connect', (client, config) => client.connect(config))
    instances.handle('client', 'disconnect', (client) => client.disconnect())
    instances.handle('client', 'refresh', (client) => client.refresh())
    instances.handle('client', 'callTool', (client, name, args) => client.callTool(name, args))
    instances.handle('client', 'readResource', (client, uri) => client.readResource(uri))
    instances.handle('client', 'getPrompt', (client, name, args) => client.getPrompt(name, args))
    instances.handle('client', 'ping', (client) => client.ping())
    instances.handle('client', 'history', (client) => client.history)
    instances.handle('client', 'clearHistory', (client) => client.clearHistory())
  },

  /** Au moins un serveur démarré ou un client connecté. */
  busy() {
    return !!instances?.busy()
  },

  async deactivate() {
    await instances?.dispose()
    instances = null
  }
}
