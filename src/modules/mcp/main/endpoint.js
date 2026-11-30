import http from 'http'
import { randomUUID } from 'crypto'
import { LATEST_PROTOCOL_VERSION, MAX_LOG, PROTOCOL_VERSIONS, RPC_ERRORS } from '../shared/constants'
import { t } from '../shared/i18n'

/** Taille maximale d'une requête (octets). */
const MAX_BODY = 4 * 1024 * 1024
/** Délai de regroupement des états diffusés à l'interface (ms). */
const STATUS_DEBOUNCE = 250
/** Sessions récentes conservées dans l'état (affichage). */
const MAX_SESSIONS = 50

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

/** Erreur JSON-RPC à renvoyer telle quelle au client. */
export class RpcError extends Error {
  constructor(code, message, data) {
    super(message)
    this.code = code
    this.data = data
  }
}

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result })
const rpcError = (id, code, message, data) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: { code, message, ...(data === undefined ? {} : { data }) }
})

/** Origine acceptée : absente (client hors navigateur) ou locale (protection contre le DNS rebinding). */
export function isAllowedOrigin(origin) {
  if (!origin) return true
  try {
    return LOCAL_HOSTS.has(new URL(origin).hostname)
  } catch {
    return false
  }
}

/** Adresse à donner aux clients : une écoute sur toutes les interfaces est jointe en local. */
export function endpointUrl({ host, port, path }) {
  const shown =
    !host || host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '[::1]' : host.includes(':') ? `[${host}]` : host
  return `http://${shown}:${port}${path}`
}

export function normalizePath(path) {
  const p = String(path ?? '').trim() || '/mcp'
  return p.startsWith('/') ? p : `/${p}`
}

/**
 * Point d'accès MCP en HTTP Streamable (POST de messages JSON-RPC, réponses `application/json`),
 * commun au serveur simulé et au serveur de pilotage. Le contenu (outils, ressources, prompts) vient
 * de `handler` :
 *   info()                    { name, version }
 *   instructions()            texte facultatif renvoyé à l'initialisation
 *   tools()                   [{ name, title?, description?, inputSchema }]
 *   callTool(name, args)      résultat MCP ({ content, structuredContent?, isError? })
 *   resources()               [{ uri, name, mimeType? }]  (facultatif)
 *   readResource(uri)         { contents: [...] }          (facultatif)
 *   prompts()                 [{ name, description?, arguments? }] (facultatif)
 *   getPrompt(name, args)     { description?, messages }   (facultatif)
 *
 * Sessions : un identifiant `Mcp-Session-Id` est attribué à l'initialisation et exigé ensuite
 * (400 s'il manque, 404 s'il est inconnu ou clos par DELETE). Jeton « Bearer » facultatif.
 * Défauts injectables (serveur simulé) : delay, noResponse, cut, exception, badStatus.
 */
export class McpEndpoint {
  server = null
  config = null
  /** session -> { id, clientInfo, protocolVersion, created, last, requests } */
  sessions = new Map()
  requests = 0
  logEntries = []
  faults = []
  /** Requêtes laissées sans réponse (défaut noResponse), fermées à l'arrêt. */
  pending = new Set()
  statusTimer = null

  constructor({ handler, onStatus = () => {}, onLog = () => {} }) {
    this.handler = handler
    this.onStatus = onStatus
    this.onLog = onLog
  }

  status() {
    const running = !!this.server
    return {
      running,
      endpoint: running ? endpointUrl(this.config) : null,
      config: this.config,
      requests: this.requests,
      sessions: [...this.sessions.values()].sort((a, b) => b.last.localeCompare(a.last))
    }
  }

  logs() {
    return this.logEntries
  }

  clearLogs() {
    this.logEntries = []
    return []
  }

  log(level, message, detail) {
    const entry = { id: randomUUID(), time: new Date().toISOString(), level, message, ...(detail ? { detail } : {}) }
    this.logEntries.push(entry)
    if (this.logEntries.length > MAX_LOG) this.logEntries.splice(0, this.logEntries.length - MAX_LOG)
    this.onLog(entry)
  }

  /** État diffusé au plus toutes les 250 ms (rafales de requêtes). */
  changed() {
    if (this.statusTimer) return
    this.statusTimer = setTimeout(() => {
      this.statusTimer = null
      this.onStatus(this.status())
    }, STATUS_DEBOUNCE)
  }

  async start(input) {
    if (this.server) throw new Error(t('errors.alreadyStarted'))
    const port = Number(input.port)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(t('mcp.errors.invalidPort'))
    const config = { ...input, port, host: input.host || '127.0.0.1', path: normalizePath(input.path) }
    const server = http.createServer((req, res) => this.onRequest(req, res))
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, config.host, () => {
          server.off('error', reject)
          resolve()
        })
      })
    } catch (err) {
      server.close()
      if (err.code === 'EACCES') throw new Error(t('mcp.errors.portPrivileged', { port }), { cause: err })
      if (err.code === 'EADDRINUSE') throw new Error(t('mcp.errors.portInUse', { port }), { cause: err })
      throw err
    }
    server.on('error', (err) => this.log('error', t('mcp.log.socketError', { message: err.message })))
    this.server = server
    this.config = config
    this.requests = 0
    this.sessions.clear()
    this.log('info', t('mcp.log.started', { url: endpointUrl(config) }))
    this.onStatus(this.status())
    return this.status()
  }

  async stop() {
    const server = this.server
    clearTimeout(this.statusTimer)
    this.statusTimer = null
    this.server = null
    if (server) {
      for (const res of this.pending) res.socket?.destroy()
      this.pending.clear()
      server.closeAllConnections?.()
      await new Promise((resolve) => server.close(() => resolve()))
      this.sessions.clear()
      this.log('info', t('mcp.log.stopped'))
    }
    this.onStatus(this.status())
    return this.status()
  }

  /** Configuration modifiée à chaud (jeton, nom…) ; l'adresse d'écoute ne change qu'au redémarrage. */
  update(patch) {
    if (!this.server) return this.status()
    const { host, port, path, ...rest } = patch ?? {}
    this.config = { ...this.config, ...rest }
    this.changed()
    return this.status()
  }

  setFaults(faults = []) {
    this.faults = faults
  }

  fault(type) {
    return this.faults.find((f) => f.type === type)
  }

  // --- Transport HTTP ---------------------------------------------------------------

  send(res, status, body, headers = {}) {
    if (res.headersSent || res.destroyed) return
    const json = body === undefined ? null : JSON.stringify(body)
    res.writeHead(status, {
      ...(json === null ? {} : { 'content-type': 'application/json' }),
      ...headers
    })
    res.end(json ?? undefined)
  }

  async onRequest(req, res) {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname !== this.config.path)
      return this.send(res, 404, rpcError(null, RPC_ERRORS.invalidRequest, 'Not found'))
    if (!isAllowedOrigin(req.headers.origin)) {
      this.log('warn', t('mcp.log.originRejected', { origin: req.headers.origin }))
      return this.send(res, 403, rpcError(null, RPC_ERRORS.invalidRequest, 'Forbidden origin'))
    }
    if (this.config.token && req.headers.authorization !== `Bearer ${this.config.token}`) {
      this.log('warn', t('mcp.log.unauthorized', { address: req.socket.remoteAddress }))
      return this.send(res, 401, rpcError(null, RPC_ERRORS.invalidRequest, 'Unauthorized'), {
        'www-authenticate': 'Bearer'
      })
    }
    if (req.method === 'DELETE') return this.onDelete(req, res)
    if (req.method !== 'POST') {
      // Pas de flux SSE ouvert par le serveur : GET n'est pas pris en charge (autorisé par la spécification).
      return this.send(res, 405, undefined, { allow: 'POST, DELETE' })
    }

    let body
    try {
      body = await readBody(req)
    } catch (err) {
      return this.send(res, 413, rpcError(null, RPC_ERRORS.invalidRequest, err.message))
    }
    let message
    try {
      message = JSON.parse(body)
    } catch {
      this.log('warn', t('mcp.log.parseError'))
      return this.send(res, 400, rpcError(null, RPC_ERRORS.parse, 'Parse error'))
    }

    const messages = Array.isArray(message) ? message : [message]
    const requests = messages.filter((m) => m && typeof m === 'object' && m.method !== undefined && m.id !== undefined)
    // Notifications et réponses du client seules : accusé de réception sans contenu.
    if (!requests.length) {
      for (const m of messages) if (m?.method) this.log('info', t('mcp.log.notification', { method: m.method }))
      return this.send(res, 202)
    }

    const initializing = requests.some((m) => m.method === 'initialize')
    const sessionId = req.headers['mcp-session-id']
    let session = null
    if (!initializing) {
      if (!sessionId) return this.send(res, 400, rpcError(null, RPC_ERRORS.invalidRequest, 'Missing Mcp-Session-Id'))
      session = this.sessions.get(sessionId)
      if (!session) return this.send(res, 404, rpcError(null, RPC_ERRORS.invalidRequest, 'Unknown session'))
    }

    if (await this.applyFaults(req, res, requests)) return

    const headers = {}
    const replies = []
    for (const m of messages) {
      if (m?.method === 'initialize' && m.id !== undefined) {
        session = this.openSession(m.params)
        headers['mcp-session-id'] = session.id
      }
      const reply = await this.dispatch(m, session)
      if (reply) replies.push(reply)
    }
    if (session) {
      session.last = new Date().toISOString()
      session.requests += requests.length
    }
    this.requests += requests.length
    this.changed()
    this.send(res, 200, Array.isArray(message) ? replies : replies[0], headers)
  }

  onDelete(req, res) {
    const id = req.headers['mcp-session-id']
    if (!id || !this.sessions.delete(id))
      return this.send(res, 404, rpcError(null, RPC_ERRORS.invalidRequest, 'Unknown session'))
    this.log('info', t('mcp.log.sessionClosed', { session: id.slice(0, 8) }))
    this.changed()
    this.send(res, 200)
  }

  /** Défauts injectés : `true` si la requête a été traitée (pas de réponse normale). */
  async applyFaults(req, res, requests) {
    const delay = Number(this.fault('delay')?.params?.ms) || 0
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
    const label = requests.map((m) => m.method).join(', ')
    if (this.fault('cut')) {
      this.log('warn', t('mcp.log.faultCut', { method: label }))
      req.socket.destroy()
      return true
    }
    if (this.fault('noResponse')) {
      this.log('warn', t('mcp.log.faultNoResponse', { method: label }))
      this.pending.add(res)
      res.on('close', () => this.pending.delete(res))
      return true
    }
    const bad = this.fault('badStatus')
    if (bad) {
      const status = Number(bad.params?.code) || 500
      this.log('warn', t('mcp.log.faultStatus', { method: label, status }))
      res.writeHead(status, { 'content-type': 'text/plain' })
      res.end(http.STATUS_CODES[status] ?? 'Error')
      return true
    }
    const exception = this.fault('exception')
    if (exception) {
      const code = Number(exception.params?.code) || RPC_ERRORS.internal
      this.log('warn', t('mcp.log.faultException', { method: label, code }))
      const replies = requests.map((m) => rpcError(m.id, code, 'Fault injected by Sulfur'))
      this.send(res, 200, replies.length === 1 ? replies[0] : replies)
      return true
    }
    return false
  }

  openSession(params) {
    const session = {
      id: randomUUID(),
      clientInfo: params?.clientInfo ?? null,
      protocolVersion: negotiateVersion(params?.protocolVersion),
      created: new Date().toISOString(),
      last: new Date().toISOString(),
      requests: 0
    }
    this.sessions.set(session.id, session)
    if (this.sessions.size > MAX_SESSIONS) this.sessions.delete(this.sessions.keys().next().value)
    const client = session.clientInfo
      ? `${session.clientInfo.name ?? '?'} ${session.clientInfo.version ?? ''}`.trim()
      : '?'
    this.log(
      'info',
      t('mcp.log.sessionOpened', { client, session: session.id.slice(0, 8), version: session.protocolVersion })
    )
    return session
  }

  // --- Méthodes MCP -------------------------------------------------------------------

  /** Réponse JSON-RPC à un message (null pour une notification ou une réponse du client). */
  async dispatch(message, session) {
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0') {
      return rpcError(message?.id, RPC_ERRORS.invalidRequest, 'Invalid Request')
    }
    if (message.method === undefined) return null
    if (message.id === undefined) {
      this.log('info', t('mcp.log.notification', { method: message.method }))
      return null
    }
    const { id, method, params = {} } = message
    try {
      const result = await this.call(method, params, session)
      this.log('info', describe(method, params), { request: message, response: result })
      return rpcResult(id, result)
    } catch (err) {
      const code = err instanceof RpcError ? err.code : RPC_ERRORS.internal
      this.log('error', t('mcp.log.requestError', { method, message: err.message }), { request: message })
      return rpcError(id, code, err.message, err instanceof RpcError ? err.data : undefined)
    }
  }

  async call(method, params, session) {
    const h = this.handler
    switch (method) {
      case 'initialize':
        return {
          protocolVersion: session.protocolVersion,
          capabilities: {
            tools: { listChanged: false },
            ...(h.resources ? { resources: { listChanged: false, subscribe: false } } : {}),
            ...(h.prompts ? { prompts: { listChanged: false } } : {}),
            logging: {}
          },
          serverInfo: h.info(),
          ...(h.instructions?.() ? { instructions: h.instructions() } : {})
        }
      case 'ping':
      case 'logging/setLevel':
        return {}
      case 'tools/list':
        return { tools: await h.tools() }
      case 'tools/call': {
        if (typeof params.name !== 'string') throw new RpcError(RPC_ERRORS.invalidParams, 'Missing tool name')
        return h.callTool(params.name, params.arguments ?? {})
      }
      case 'resources/list':
        if (!h.resources) break
        return { resources: await h.resources() }
      case 'resources/templates/list':
        if (!h.resources) break
        return { resourceTemplates: [] }
      case 'resources/read':
        if (!h.readResource) break
        return h.readResource(String(params.uri ?? ''))
      case 'prompts/list':
        if (!h.prompts) break
        return { prompts: await h.prompts() }
      case 'prompts/get':
        if (!h.getPrompt) break
        return h.getPrompt(String(params.name ?? ''), params.arguments ?? {})
    }
    throw new RpcError(RPC_ERRORS.methodNotFound, `Method not found: ${method}`)
  }
}

/** Version demandée par le client si elle est prise en charge, la plus récente sinon. */
export const negotiateVersion = (requested) =>
  PROTOCOL_VERSIONS.includes(requested) ? requested : LATEST_PROTOCOL_VERSION

/** Ligne de journal d'une requête : méthode et objet visé. */
function describe(method, params) {
  const target = params?.name ?? params?.uri
  return target ? `${method} · ${target}` : method
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('Payload too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}
