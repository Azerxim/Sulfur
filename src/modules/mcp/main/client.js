import { randomUUID } from 'crypto'
import { DEFAULT_CLIENT_CONFIG, LATEST_PROTOCOL_VERSION, MCP_MODULE, PROTOCOL_VERSIONS } from '../shared/constants'
import { t } from '../shared/i18n'
import { StdioTransport } from './stdio'

const MAX_HISTORY = 200

/**
 * Réponse JSON-RPC d'identifiant `id` dans un corps `application/json` ou `text/event-stream`
 * (événements SSE dont le champ data porte un message JSON-RPC).
 */
export function parseRpcBody(body, contentType, id) {
  const messages = []
  if (/text\/event-stream/i.test(contentType ?? '')) {
    for (const event of body.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).replace(/^ /, ''))
        .join('\n')
      if (data) messages.push(JSON.parse(data))
    }
  } else {
    const parsed = JSON.parse(body)
    messages.push(...(Array.isArray(parsed) ? parsed : [parsed]))
  }
  return messages.find((m) => m && m.id === id && ('result' in m || 'error' in m)) ?? null
}

/**
 * Transport HTTP Streamable : un POST par message, réponse JSON ou SSE ; session `Mcp-Session-Id`
 * attribuée à l'initialisation, fermée par DELETE.
 */
export class HttpTransport {
  sessionId = null
  protocolVersion = null

  constructor({ url, token, onSessionLost = () => {} }) {
    this.url = url
    this.token = token
    this.onSessionLost = onSessionLost
  }

  headers(extra = {}) {
    return {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
      ...(this.sessionId ? { 'mcp-session-id': this.sessionId } : {}),
      ...(this.protocolVersion ? { 'mcp-protocol-version': this.protocolVersion } : {}),
      ...extra
    }
  }

  async open() {}

  /** Envoie un message ; pour une requête, retourne la réponse JSON-RPC (délai `timeout` ms). */
  async send(message, timeout) {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(timeout)
    })
    const body = await res.text()
    if (message.id === undefined) return null
    if (res.status === 404 && this.sessionId) {
      this.sessionId = null
      this.onSessionLost()
      throw new Error(t('mcp.errors.sessionExpired'))
    }
    if (!res.ok) throw new Error(t('mcp.errors.httpStatus', { status: res.status, text: body.slice(0, 200) }))
    let reply
    try {
      reply = parseRpcBody(body, res.headers.get('content-type'), message.id)
    } catch {
      throw new Error(t('mcp.errors.invalidReply'))
    }
    if (!reply) throw new Error(t('mcp.errors.invalidReply'))
    if (message.method === 'initialize') this.sessionId = res.headers.get('mcp-session-id') ?? null
    return reply
  }

  /** Ferme la session (DELETE, refus du serveur ignoré). */
  async close() {
    if (!this.sessionId) return
    const headers = this.headers()
    this.sessionId = null
    await fetch(this.url, { method: 'DELETE', headers, signal: AbortSignal.timeout(2000) }).catch(() => {})
  }
}

/** Liste d'arguments : tableau, ou texte d'un argument par ligne. */
const argList = (args) =>
  Array.isArray(args)
    ? args.map(String)
    : String(args ?? '')
        .split(/\r?\n/)
        .filter((a) => a !== '')

/**
 * Client MCP, en HTTP Streamable (`transport: 'http'`, `url`, `token`) ou en stdio (`transport:
 * 'stdio'`, `command`, `args`, `cwd`, `env` : Sulfur lance le serveur et l'arrête à la
 * déconnexion) : initialisation, liste et appel des outils, lecture des ressources, prompts.
 * Chaque échange (requête, réponse, durée) est conservé dans l'historique.
 */
export class McpClient {
  config = null
  session = null
  transport = null
  history = []
  nextId = 1

  /**
   * `onStderr(ligne)` : sortie d'erreur d'un serveur stdio ; `onClose({ code, signal })` : arrêt
   * inattendu de son processus ; `onNotification(message)` : notification du serveur.
   */
  constructor({
    onStatus = () => {},
    onExchange = () => {},
    onStderr = () => {},
    onClose = () => {},
    onNotification = () => {}
  } = {}) {
    this.onStatus = onStatus
    this.onExchange = onExchange
    this.onStderr = onStderr
    this.onClose = onClose
    this.onNotification = onNotification
  }

  get connected() {
    return !!this.session
  }

  status() {
    const s = this.session
    const stdio = this.config?.transport === 'stdio'
    return {
      connected: !!s,
      transport: this.config?.transport ?? 'http',
      url: s ? (stdio ? null : this.config.url) : null,
      ...(s
        ? {
            pid: this.transport?.pid ?? null,
            sessionId: s.id,
            protocolVersion: s.protocolVersion,
            serverInfo: s.serverInfo,
            capabilities: s.capabilities,
            instructions: s.instructions,
            tools: s.tools,
            resources: s.resources,
            prompts: s.prompts
          }
        : {})
    }
  }

  changed() {
    this.onStatus(this.status())
    return this.status()
  }

  record(entry) {
    this.history.push(entry)
    if (this.history.length > MAX_HISTORY) this.history.splice(0, this.history.length - MAX_HISTORY)
    this.onExchange(entry)
  }

  clearHistory() {
    this.history = []
    return []
  }

  get timeout() {
    return Number(this.config?.timeout) || DEFAULT_CLIENT_CONFIG.timeout
  }

  /** Requête JSON-RPC : résultat, ou erreur traduite (transport, JSON-RPC, délai dépassé). */
  async request(method, params) {
    const id = this.nextId++
    const message = { jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }
    const started = Date.now()
    const entry = { id: randomUUID(), time: new Date().toISOString(), method, request: message }
    try {
      const reply = await this.transport.send(message, this.timeout)
      Object.assign(entry, { response: reply, ms: Date.now() - started })
      if (reply.error) throw new Error(t('mcp.errors.rpc', { code: reply.error.code, message: reply.error.message }))
      return reply.result
    } catch (err) {
      const error = err.name === 'TimeoutError' ? t('mcp.errors.timeout', { timeout: this.timeout }) : err.message
      Object.assign(entry, { error, ms: Date.now() - started })
      throw new Error(error, { cause: err })
    } finally {
      this.record(entry)
    }
  }

  async notify(method) {
    const message = { jsonrpc: '2.0', method }
    await this.transport.send(message, this.timeout)
    this.record({ id: randomUUID(), time: new Date().toISOString(), method, request: message })
  }

  createTransport(config) {
    if (config.transport === 'stdio') {
      if (!String(config.command ?? '').trim()) throw new Error(t('mcp.errors.noCommand'))
      const transport = new StdioTransport({
        command: config.command,
        args: argList(config.args),
        cwd: config.cwd,
        env: config.env ?? {},
        onStderr: (line) => this.onStderr(line),
        onNotification: (message) => this.onNotification(message),
        onClose: (info) => {
          // Arrêt du processus sans déconnexion demandée : la session est perdue.
          if (this.transport !== transport || this.closing) return
          this.session = null
          this.transport = null
          this.changed()
          this.onClose(info)
        }
      })
      return transport
    }
    let url
    try {
      url = new URL(config.url)
    } catch {
      throw new Error(t('mcp.errors.invalidUrl', { url: config.url }))
    }
    if (!/^https?:$/.test(url.protocol)) throw new Error(t('mcp.errors.invalidUrl', { url: config.url }))
    return new HttpTransport({
      url: config.url,
      token: config.token,
      onSessionLost: () => {
        this.session = null
        this.changed()
      }
    })
  }

  async connect(input) {
    if (this.session || this.transport) throw new Error(t('mcp.errors.alreadyConnected'))
    const config = { ...DEFAULT_CLIENT_CONFIG, ...input }
    const transport = this.createTransport(config)
    this.config = config
    this.transport = transport
    try {
      await transport.open()
      const result = await this.request('initialize', {
        protocolVersion: LATEST_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'sulfur', version: MCP_MODULE.version }
      })
      if (!PROTOCOL_VERSIONS.includes(result.protocolVersion)) {
        throw new Error(t('mcp.errors.unsupportedVersion', { version: result.protocolVersion }))
      }
      transport.protocolVersion = result.protocolVersion
      this.session = {
        id: transport.sessionId ?? null,
        protocolVersion: result.protocolVersion,
        serverInfo: result.serverInfo ?? null,
        capabilities: result.capabilities ?? {},
        instructions: result.instructions ?? '',
        tools: [],
        resources: [],
        prompts: []
      }
      await this.notify('notifications/initialized')
      await this.refresh()
    } catch (err) {
      await this.disconnect()
      throw err
    }
    return this.changed()
  }

  requireConnected() {
    if (!this.session) throw new Error(t('errors.notConnected'))
  }

  /** Relit les outils, ressources et prompts annoncés par le serveur. */
  async refresh() {
    this.requireConnected()
    const caps = this.session.capabilities
    if (caps.tools) this.session.tools = (await this.request('tools/list', {})).tools ?? []
    if (caps.resources) this.session.resources = (await this.request('resources/list', {})).resources ?? []
    if (caps.prompts) this.session.prompts = (await this.request('prompts/list', {})).prompts ?? []
    return this.changed()
  }

  async callTool(name, args = {}) {
    this.requireConnected()
    return this.request('tools/call', { name, arguments: args })
  }

  async readResource(uri) {
    this.requireConnected()
    return this.request('resources/read', { uri })
  }

  async getPrompt(name, args = {}) {
    this.requireConnected()
    return this.request('prompts/get', { name, arguments: args })
  }

  async ping() {
    this.requireConnected()
    return this.request('ping')
  }

  /** Ferme la session : DELETE en HTTP, arrêt du processus en stdio. */
  async disconnect() {
    const transport = this.transport
    this.session = null
    this.transport = null
    if (transport) {
      this.closing = true
      try {
        await transport.close()
      } finally {
        this.closing = false
      }
    }
    return this.changed()
  }
}
