import { useSyncExternalStore } from 'react'

/**
 * Serveurs MCP installés, tenus par le process principal (service `mcp-servers`) : liste et état de
 * chacun, lus avant le premier rendu (pages de la barre latérale) puis suivis en direct.
 */
let state = { servers: [] }
const listeners = new Set()
let followed = false

function set(next) {
  if (!next?.servers) return
  state = next
  listeners.forEach((listener) => listener())
}

export async function loadMcpServers() {
  const api = window.sulfur
  if (!api) return
  if (!followed) {
    followed = true
    api.on('mcp-servers:status', set)
  }
  try {
    set(await api.invoke('mcp-servers:state'))
  } catch {
    // service absent : aucune page de serveur
  }
}

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Liste des serveurs : [{ id, name, transport, command, args, …, state, error, pid, client }]. */
export const useMcpServers = () => useSyncExternalStore(subscribe, () => state).servers

/** Identifiant de page d'un serveur dans la barre latérale. */
export const serverPageId = (id) => `mcp-servers/${id}`

const invoke = (action, ...args) => window.sulfur.invoke(`mcp-servers:${action}`, ...args)

/** Canaux du service ; les actions qui changent la liste mettent l'état à jour aussitôt. */
export const mcpServersApi = {
  save: async (server) => {
    const result = await invoke('save', server)
    set(result)
    return result.server
  },
  remove: async (id) => set(await invoke('remove', id)),
  start: (id) => invoke('start', id),
  stop: async (id) => set(await invoke('stop', id)),
  restart: (id) => invoke('restart', id),
  discover: () => invoke('discover'),
  import: async (list) => {
    const result = await invoke('import', list)
    set(result)
    return result.added
  },
  /** API d'un serveur, de la même forme que celle du client du module MCP (explorateur, historique). */
  server: (id) => ({
    refresh: () => invoke('refresh', id),
    callTool: (name, args) => invoke('callTool', id, name, args),
    readResource: (uri) => invoke('readResource', id, uri),
    getPrompt: (name, args) => invoke('getPrompt', id, name, args),
    logs: () => invoke('logs', id),
    clearLogs: () => invoke('clearLogs', id),
    history: () => invoke('history', id),
    clearHistory: () => invoke('clearHistory', id),
    onLog: (fn) => window.sulfur.on('mcp-servers:log', (e) => e.server === id && fn(e.entry)),
    onExchange: (fn) => window.sulfur.on('mcp-servers:exchange', (e) => e.server === id && fn(e.entry))
  })
}
