import fs from 'fs'
import os from 'os'
import path from 'path'
import { randomBytes, randomUUID } from 'crypto'
import { t } from '@azerxim/sulfur-sdk'
import { MCP_SERVERS_MODULE } from '@shared/mcp-servers'
import { McpClient } from '@modules/mcp/main/client'
import { killTree, launch } from '@modules/mcp/main/stdio'

const MAX_LOG = 500
/** Délai entre deux tentatives de connexion à un serveur HTTP lancé par Sulfur (ms). */
const RETRY_DELAY = 500

export const TRANSPORTS = ['stdio', 'http']

/** Serveur MCP installé : lancé par Sulfur (stdio, ou HTTP avec commande de lancement) ou joint par URL. */
export const DEFAULT_SERVER = {
  name: '',
  transport: 'stdio',
  command: '',
  args: [],
  cwd: '',
  env: {},
  url: '',
  token: '',
  /** HTTP : lancer la commande avant de se connecter (serveur arrêté avec Sulfur). */
  launch: false,
  /** Délai d'attente des réponses et du démarrage (ms) : certains serveurs démarrent lentement. */
  timeout: 30000,
  autoStart: false
}

/** Configuration propre (types, valeurs par défaut) ; erreur traduite si elle est incomplète. */
export function normalizeServer(input) {
  const s = { ...DEFAULT_SERVER, ...input }
  const server = {
    id: typeof s.id === 'string' && s.id ? s.id : `mcp-${randomBytes(3).toString('hex')}`,
    name: String(s.name ?? '').trim(),
    transport: TRANSPORTS.includes(s.transport) ? s.transport : 'stdio',
    command: String(s.command ?? '').trim(),
    args: (Array.isArray(s.args) ? s.args : String(s.args ?? '').split(/\r?\n/)).map(String).filter((a) => a !== ''),
    cwd: String(s.cwd ?? '').trim(),
    env: Object.fromEntries(
      Object.entries(s.env && typeof s.env === 'object' ? s.env : {})
        .filter(([k]) => k.trim())
        .map(([k, v]) => [k.trim(), String(v ?? '')])
    ),
    url: String(s.url ?? '').trim(),
    token: String(s.token ?? '').trim(),
    launch: s.transport === 'http' && !!s.launch,
    timeout: Math.max(1000, Number(s.timeout) || DEFAULT_SERVER.timeout),
    autoStart: !!s.autoStart
  }
  if (!server.name) throw new Error(t('mcpServers.errors.emptyName'))
  if ((server.transport === 'stdio' || server.launch) && !server.command) {
    throw new Error(t('mcpServers.errors.noCommand'))
  }
  if (server.transport === 'http') {
    let url
    try {
      url = new URL(server.url)
    } catch {
      throw new Error(t('mcpServers.errors.invalidUrl', { url: server.url }))
    }
    if (!/^https?:$/.test(url.protocol)) throw new Error(t('mcpServers.errors.invalidUrl', { url: server.url }))
  }
  return server
}

// --- Serveurs déclarés dans les clients IA de la machine ------------------------------

/** Fichiers de configuration MCP connus : [{ source, file, read(json) → { nom: définition } }]. */
export function clientConfigFiles(home = os.homedir(), platform = process.platform, env = process.env) {
  const appData = env.APPDATA ?? path.join(home, 'AppData', 'Roaming')
  const config =
    platform === 'win32'
      ? appData
      : platform === 'darwin'
        ? path.join(home, 'Library', 'Application Support')
        : (env.XDG_CONFIG_HOME ?? path.join(home, '.config'))
  return [
    { source: 'Claude Code', file: path.join(home, '.claude.json'), read: (j) => j.mcpServers },
    {
      source: 'Claude Desktop',
      file: path.join(config, 'Claude', 'claude_desktop_config.json'),
      read: (j) => j.mcpServers
    },
    { source: 'Cursor', file: path.join(home, '.cursor', 'mcp.json'), read: (j) => j.mcpServers },
    { source: 'VS Code', file: path.join(config, 'Code', 'User', 'mcp.json'), read: (j) => j.servers }
  ]
}

/** Définition d'un client IA (`command`/`args`/`env` ou `url`/`headers`) convertie en serveur Sulfur. */
export function fromClientDefinition(name, def) {
  if (!def || typeof def !== 'object') return null
  const http = !!def.url && !def.command
  const auth = def.headers?.Authorization ?? def.headers?.authorization ?? ''
  return {
    name,
    transport: http ? 'http' : 'stdio',
    command: http ? '' : String(def.command ?? ''),
    args: Array.isArray(def.args) ? def.args.map(String) : [],
    cwd: String(def.cwd ?? ''),
    env: def.env && typeof def.env === 'object' ? def.env : {},
    url: http ? String(def.url) : '',
    token: /^Bearer /i.test(auth) ? auth.slice(7) : ''
  }
}

/** Serveurs MCP déclarés dans les clients IA de la machine (fichiers absents ou illisibles ignorés). */
export function discoverServers(files = clientConfigFiles()) {
  const found = []
  for (const { source, file, read } of files) {
    let json
    try {
      json = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      continue
    }
    for (const [name, def] of Object.entries(read(json) ?? {})) {
      const server = fromClientDefinition(name, def)
      if (server) found.push({ source, file, ...server })
    }
  }
  return found
}

// --- Exécution ---------------------------------------------------------------------

/**
 * Serveurs MCP installés sur la machine, gérés par Sulfur : configuration (section `servers`),
 * lancement (processus stdio, ou commande puis connexion HTTP), arrêt, appels d'outils, journal
 * (sortie d'erreur du serveur, démarrage, arrêt) et historique des échanges.
 *
 * Canaux `mcp-servers:*` : state, save, remove, start, stop, restart, refresh, callTool,
 * readResource, getPrompt, logs, clearLogs, history, clearHistory, discover, import.
 * Événements : `mcp-servers:status` (état complet), `mcp-servers:log` et `mcp-servers:exchange`
 * ({ server, entry }).
 */
export function createMcpServers(ctx) {
  /** id -> { client, process, state, error, startedAt, logs, starting } */
  const runtime = new Map()

  const configs = () => (Array.isArray(ctx.config().servers) ? ctx.config().servers : [])
  const save = (list) => ctx.setConfig('servers', list)
  const configOf = (id) => {
    const server = configs().find((s) => s.id === id)
    if (!server) throw new Error(t('mcpServers.errors.unknown', { id: String(id) }))
    return server
  }

  function entry(id) {
    let e = runtime.get(id)
    if (!e) {
      e = { client: null, process: null, state: 'stopped', error: null, startedAt: null, logs: [] }
      e.client = new McpClient({
        onStatus: () => changed(),
        onExchange: (item) => ctx.emit('exchange', { server: id, entry: item }),
        onStderr: (line) => log(id, 'info', line),
        onNotification: (message) => log(id, 'info', t('mcpServers.log.notification', { method: message.method })),
        onClose: ({ code, signal }) => {
          e.state = 'error'
          e.error = t('mcpServers.log.exited', { code: code ?? signal ?? '?' })
          log(id, 'error', e.error)
          changed()
        }
      })
      runtime.set(id, e)
    }
    return e
  }

  function log(id, level, message) {
    const e = entry(id)
    const item = { id: randomUUID(), time: new Date().toISOString(), level, message }
    e.logs.push(item)
    if (e.logs.length > MAX_LOG) e.logs.splice(0, e.logs.length - MAX_LOG)
    ctx.emit('log', { server: id, entry: item })
  }

  function serverState(server) {
    const e = runtime.get(server.id)
    const client = e?.client.status() ?? { connected: false }
    return {
      ...server,
      state: e?.state ?? 'stopped',
      error: e?.error ?? null,
      startedAt: e?.startedAt ?? null,
      pid: client.pid ?? e?.process?.pid ?? null,
      client
    }
  }

  const state = () => {
    const servers = configs().map(serverState)
    return { servers, running: servers.some((s) => s.state === 'running' || s.state === 'starting') }
  }

  let timer = null
  /** État diffusé au plus toutes les 100 ms. */
  function changed() {
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      ctx.emit('status', state())
    }, 100)
  }

  /** Commande de lancement d'un serveur HTTP : sortie du processus dans le journal. */
  async function launchProcess(id, server) {
    const child = await launch({ command: server.command, args: server.args, cwd: server.cwd, env: server.env })
    const e = entry(id)
    e.process = child
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8')
      let buffer = ''
      stream.on('data', (chunk) => {
        buffer += chunk
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop()
        for (const line of lines) if (line.trim()) log(id, 'info', line)
      })
    }
    child.once('exit', (code, signal) => {
      if (e.process !== child) return
      e.process = null
      if (e.state === 'stopped') return
      e.state = 'error'
      e.error = t('mcpServers.log.exited', { code: code ?? signal ?? '?' })
      log(id, 'error', e.error)
      e.client.disconnect().catch(() => {})
      changed()
    })
  }

  /** Connexion HTTP répétée jusqu'au délai d'attente (le serveur lancé met du temps à écouter). */
  async function connectWithRetry(e, server) {
    const deadline = Date.now() + server.timeout
    for (;;) {
      try {
        return await e.client.connect({
          transport: 'http',
          url: server.url,
          token: server.token,
          timeout: server.timeout
        })
      } catch (err) {
        if (!e.process || Date.now() + RETRY_DELAY > deadline) throw err
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY))
      }
    }
  }

  async function start(id) {
    const server = configOf(id)
    const e = entry(id)
    if (e.state === 'running' || e.state === 'starting') throw new Error(t('mcpServers.errors.alreadyStarted'))
    e.state = 'starting'
    e.error = null
    changed()
    log(
      id,
      'info',
      t('mcpServers.log.starting', {
        target: server.transport === 'stdio' || server.launch ? [server.command, ...server.args].join(' ') : server.url
      })
    )
    try {
      if (server.transport === 'stdio') {
        await e.client.connect({
          transport: 'stdio',
          command: server.command,
          args: server.args,
          cwd: server.cwd,
          env: server.env,
          timeout: server.timeout
        })
      } else {
        if (server.launch) await launchProcess(id, server)
        await connectWithRetry(e, server)
      }
      e.state = 'running'
      e.startedAt = new Date().toISOString()
      const info = e.client.status().serverInfo
      log(
        id,
        'info',
        t('mcpServers.log.started', {
          server: `${info?.name ?? '?'} ${info?.version ?? ''}`.trim(),
          tools: e.client.status().tools.length
        })
      )
    } catch (err) {
      e.state = 'error'
      e.error = err.message
      log(id, 'error', err.message)
      await stopProcess(e)
      changed()
      throw err
    }
    changed()
    return serverState(server)
  }

  async function stopProcess(e) {
    const child = e.process
    e.process = null
    if (child) await killTree(child)
  }

  async function stop(id) {
    const e = runtime.get(id)
    if (!e) return state()
    const wasActive = e.state === 'running' || e.state === 'starting'
    e.state = 'stopped'
    e.error = null
    e.startedAt = null
    await e.client.disconnect().catch(() => {})
    await stopProcess(e)
    if (wasActive) log(id, 'info', t('mcpServers.log.stopped'))
    changed()
    return state()
  }

  const clientOf = (id) => {
    configOf(id)
    const e = runtime.get(id)
    if (!e?.client.connected) throw new Error(t('mcpServers.errors.notStarted'))
    return e.client
  }

  function upsert(input) {
    const server = normalizeServer(input)
    const list = configs()
    if (list.some((s) => s.id !== server.id && s.name.toLowerCase() === server.name.toLowerCase())) {
      throw new Error(t('mcpServers.errors.duplicateName', { name: server.name }))
    }
    save(list.some((s) => s.id === server.id) ? list.map((s) => (s.id === server.id ? server : s)) : [...list, server])
    return server
  }

  return {
    state,
    start,
    stop,
    async restart(id) {
      await stop(id)
      return start(id)
    },
    /** Crée (sans `id`) ou modifie un serveur ; un serveur en marche garde ses réglages jusqu'au redémarrage. */
    save(input) {
      const server = upsert(input)
      changed()
      return { server, ...state() }
    },
    async remove(id) {
      configOf(id)
      await stop(id)
      runtime.delete(id)
      save(configs().filter((s) => s.id !== id))
      changed()
      return state()
    },
    refresh: async (id) => clientOf(id).refresh(),
    callTool: async (id, name, args) => clientOf(id).callTool(name, args),
    readResource: async (id, uri) => clientOf(id).readResource(uri),
    getPrompt: async (id, name, args) => clientOf(id).getPrompt(name, args),
    logs: (id) => runtime.get(id)?.logs ?? [],
    clearLogs(id) {
      if (runtime.has(id)) runtime.get(id).logs = []
      return []
    },
    history: (id) => runtime.get(id)?.client.history ?? [],
    clearHistory: (id) => runtime.get(id)?.client.clearHistory() ?? [],
    /** Serveurs des clients IA de la machine, marqués s'ils sont déjà dans Sulfur (même nom). */
    discover(files) {
      const names = new Set(configs().map((s) => s.name.toLowerCase()))
      return discoverServers(files).map((s) => ({ ...s, imported: names.has(s.name.toLowerCase()) }))
    },
    /** Ajoute des serveurs découverts (ceux dont le nom existe déjà sont ignorés). */
    import(list = []) {
      const names = new Set(configs().map((s) => s.name.toLowerCase()))
      const added = []
      for (const item of list) {
        if (names.has(String(item.name ?? '').toLowerCase())) continue
        const { source: _source, file: _file, imported: _imported, ...server } = item
        added.push(upsert(server))
        names.add(server.name.toLowerCase())
      }
      changed()
      return { added: added.map((s) => s.id), ...state() }
    },
    /** Démarrage de Sulfur : serveurs à démarrage automatique lancés (échecs journalisés). */
    async resume() {
      await Promise.all(
        configs()
          .filter((s) => s.autoStart)
          .map((s) => start(s.id).catch(() => {}))
      )
    },
    async dispose() {
      clearTimeout(timer)
      await Promise.all([...runtime.keys()].map((id) => stop(id)))
    }
  }
}

let service = null

/**
 * Module intégré « Serveurs MCP » (section MCP de la barre latérale), désactivé par défaut
 * (`disabledByDefault`, voir applyDefaultDisabled). Canal d'état `mcp-servers:status` : activité
 * du module (`running` : au moins un serveur en marche).
 */
export const mcpServersMainModule = {
  manifest: MCP_SERVERS_MODULE,
  disabledByDefault: true,

  async activate(ctx) {
    service = createMcpServers(ctx)
    const s = service
    ctx.handle('state', () => s.state())
    ctx.handle('status', () => s.state())
    ctx.handle('save', (server) => s.save(server))
    ctx.handle('remove', (id) => s.remove(id))
    ctx.handle('start', (id) => s.start(id))
    ctx.handle('stop', (id) => s.stop(id))
    ctx.handle('restart', (id) => s.restart(id))
    ctx.handle('refresh', (id) => s.refresh(id))
    ctx.handle('callTool', (id, name, args) => s.callTool(id, name, args))
    ctx.handle('readResource', (id, uri) => s.readResource(id, uri))
    ctx.handle('getPrompt', (id, name, args) => s.getPrompt(id, name, args))
    ctx.handle('logs', (id) => s.logs(id))
    ctx.handle('clearLogs', (id) => s.clearLogs(id))
    ctx.handle('history', (id) => s.history(id))
    ctx.handle('clearHistory', (id) => s.clearHistory(id))
    ctx.handle('discover', () => s.discover())
    ctx.handle('import', (list) => s.import(list))
    // Démarrage automatique sans retarder l'ouverture de la fenêtre.
    s.resume()
  },

  /** Au moins un serveur lancé : le module ne peut pas être désactivé. */
  busy() {
    return !!service?.state().running
  },

  async deactivate() {
    await service?.dispose()
    service = null
  }
}
