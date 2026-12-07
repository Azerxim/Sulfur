/** Accès IPC au module MCP du process principal. */
const invoke = (action, ...args) => window.sulfur.invoke(`mcp:${action}`, ...args)
const on = (event, listener) => window.sulfur.on(`mcp:${event}`, listener)

/** Canaux communs au serveur simulé et au serveur de pilotage. */
const endpoint = (role, id) => ({
  status: () => invoke(`${role}:status`, id),
  start: (config) => invoke(`${role}:start`, id, config),
  stop: () => invoke(`${role}:stop`, id),
  logs: () => invoke(`${role}:logs`, id),
  clearLogs: () => invoke(`${role}:clearLogs`, id),
  onStatus: (fn) => on(`${role}:${id}:status`, fn),
  onLog: (fn) => on(`${role}:${id}:log`, fn)
})

export const mcpApi = {
  server: (id) => ({
    ...endpoint('server', id),
    /** Réglages modifiés à chaud (catalogue, informations, jeton). */
    update: (patch) => invoke('server:setCatalog', id, patch)
  }),
  control: (id) => ({
    ...endpoint('control', id),
    /** Réglages modifiés à chaud (jeton, écriture autorisée). */
    update: (patch) => invoke('control:setSettings', id, patch),
    preview: () => invoke('control:preview', id)
  }),
  client: (id) => ({
    status: () => invoke('client:status', id),
    connect: (config) => invoke('client:connect', id, config),
    disconnect: () => invoke('client:disconnect', id),
    refresh: () => invoke('client:refresh', id),
    callTool: (name, args) => invoke('client:callTool', id, name, args),
    readResource: (uri) => invoke('client:readResource', id, uri),
    getPrompt: (name, args) => invoke('client:getPrompt', id, name, args),
    ping: () => invoke('client:ping', id),
    history: () => invoke('client:history', id),
    clearHistory: () => invoke('client:clearHistory', id),
    onStatus: (fn) => on(`client:${id}:status`, fn),
    onExchange: (fn) => on(`client:${id}:exchange`, fn)
  })
}
