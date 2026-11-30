import { randomUUID } from 'crypto'
import { DEFAULT_CLIENT_CONFIG, LATEST_PROTOCOL_VERSION, MCP_MODULE, PROTOCOL_VERSIONS } from '../shared/constants'
import { t } from '../shared/i18n'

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
 * Client MCP en HTTP Streamable : initialisation et session, liste et appel des outils, lecture des
 * ressources, prompts. Chaque échange (requête, réponse, durée) est conservé dans l'historique.
 */
export class McpClient {
  config = null
  session = null
  history = []
  nextId = 1

  constructor({ onStatus = () => {}, onExchange = () => {} } = {}) {
    this.onStatus = onStatus
    this.onExchange = onExchange
  }

  get connected() {
    return !!this.session
  }

  status() {
    const s = this.session
    return {
      connected: !!s,
      url: s ? this.config.url : null,
      ...(s
        ? {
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

  headers(extra = {}) {
    return {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(this.config.token ? { authorization: `Bearer ${this.config.token}` } : {}),
      ...(this.session?.id ? { 'mcp-session-id': this.session.id } : {}),
      ...(this.session?.protocolVersion ? { 'mcp-protocol-version': this.session.protocolVersion } : {}),
      ...extra
    }
  }

  /** Envoie un message ; retourne la réponse HTTP et son corps. */
  async post(message) {
    const res = await fetch(this.config.url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(Number(this.config.timeout) || DEFAULT_CLIENT_CONFIG.timeout)
    })
    return { res, body: await res.text() }
  }

  /** Requête JSON-RPC : résultat, ou erreur traduite (HTTP, JSON-RPC, délai dépassé). */
  async request(method, params) {
    const id = this.nextId++
    const message = { jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }
    const started = Date.now()
    const entry = { id: randomUUID(), time: new Date().toISOString(), method, request: message }
    try {
      const { res, body } = await this.post(message)
      if (res.status === 404 && this.session) {
        this.session = null
        this.changed()
        throw new Error(t('mcp.errors.sessionExpired'))
      }
      if (!res.ok) throw new Error(t('mcp.errors.httpStatus', { status: res.status, text: body.slice(0, 200) }))
      let reply
      try {
        reply = parseRpcBody(body, res.headers.get('content-type'), id)
      } catch {
        throw new Error(t('mcp.errors.invalidReply'))
      }
      if (!reply) throw new Error(t('mcp.errors.invalidReply'))
      if (res.headers.get('mcp-session-id') && method === 'initialize')
        entry.sessionId = res.headers.get('mcp-session-id')
      if (reply.error) {
        Object.assign(entry, { response: reply, ms: Date.now() - started })
        throw new Error(t('mcp.errors.rpc', { code: reply.error.code, message: reply.error.message }))
      }
      Object.assign(entry, { response: reply, ms: Date.now() - started })
      return { result: reply.result, sessionId: entry.sessionId }
    } catch (err) {
      const error =
        err.name === 'TimeoutError' ? t('mcp.errors.timeout', { timeout: this.config.timeout }) : err.message
      Object.assign(entry, { error, ms: Date.now() - started })
      throw new Error(error, { cause: err })
    } finally {
      this.record(entry)
    }
  }

  async notify(method) {
    const message = { jsonrpc: '2.0', method }
    const { res } = await this.post(message)
    this.record({ id: randomUUID(), time: new Date().toISOString(), method, request: message, status: res.status })
  }

  async connect(input) {
    if (this.session) throw new Error(t('mcp.errors.alreadyConnected'))
    const config = { ...DEFAULT_CLIENT_CONFIG, ...input }
    let url
    try {
      url = new URL(config.url)
    } catch {
      throw new Error(t('mcp.errors.invalidUrl', { url: config.url }))
    }
    if (!/^https?:$/.test(url.protocol)) throw new Error(t('mcp.errors.invalidUrl', { url: config.url }))
    this.config = config
    const { result, sessionId } = await this.request('initialize', {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'sulfur', version: MCP_MODULE.version }
    })
    if (!PROTOCOL_VERSIONS.includes(result.protocolVersion)) {
      throw new Error(t('mcp.errors.unsupportedVersion', { version: result.protocolVersion }))
    }
    this.session = {
      id: sessionId ?? null,
      protocolVersion: result.protocolVersion,
      serverInfo: result.serverInfo ?? null,
      capabilities: result.capabilities ?? {},
      instructions: result.instructions ?? '',
      tools: [],
      resources: [],
      prompts: []
    }
    try {
      await this.notify('notifications/initialized')
      await this.refresh()
    } catch (err) {
      this.session = null
      this.changed()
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
    if (caps.tools) this.session.tools = (await this.request('tools/list', {})).result.tools ?? []
    if (caps.resources) this.session.resources = (await this.request('resources/list', {})).result.resources ?? []
    if (caps.prompts) this.session.prompts = (await this.request('prompts/list', {})).result.prompts ?? []
    return this.changed()
  }

  async callTool(name, args = {}) {
    this.requireConnected()
    return (await this.request('tools/call', { name, arguments: args })).result
  }

  async readResource(uri) {
    this.requireConnected()
    return (await this.request('resources/read', { uri })).result
  }

  async getPrompt(name, args = {}) {
    this.requireConnected()
    return (await this.request('prompts/get', { name, arguments: args })).result
  }

  async ping() {
    this.requireConnected()
    return (await this.request('ping')).result
  }

  /** Ferme la session (DELETE, refus du serveur ignoré). */
  async disconnect() {
    const session = this.session
    this.session = null
    if (session?.id) {
      await fetch(this.config.url, {
        method: 'DELETE',
        headers: this.headers({ 'mcp-session-id': session.id }),
        signal: AbortSignal.timeout(2000)
      }).catch(() => {})
    }
    return this.changed()
  }
}
