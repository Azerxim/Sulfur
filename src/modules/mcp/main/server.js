import { DEFAULT_SERVER_CONFIG, RPC_ERRORS, TOOL_RESPONSE_TYPES } from '../shared/constants'
import { fillTemplate, promptArguments } from '../shared/template'
import { t } from '../shared/i18n'
import { McpEndpoint, RpcError } from './endpoint'

const TOOL_NAME = /^[A-Za-z0-9_.-]{1,128}$/

/** Schéma d'entrée d'un outil, saisi en JSON (vide : objet sans propriété). */
export function parseSchema(text, tool) {
  if (!String(text ?? '').trim()) return { type: 'object' }
  let schema
  try {
    schema = JSON.parse(text)
  } catch (err) {
    throw new Error(t('mcp.errors.invalidSchema', { tool, message: err.message }), { cause: err })
  }
  if (!schema || typeof schema !== 'object' || schema.type !== 'object') {
    throw new Error(t('mcp.errors.schemaNotObject', { tool }))
  }
  return schema
}

/** Catalogue vérifié (noms d'outils, schémas, doublons) : erreur traduite au premier problème. */
export function validateCatalog({ tools = [], resources = [], prompts = [] }) {
  const seen = new Set()
  for (const tool of tools) {
    if (!TOOL_NAME.test(tool.name ?? '')) throw new Error(t('mcp.errors.invalidToolName', { name: tool.name ?? '' }))
    if (seen.has(tool.name)) throw new Error(t('mcp.errors.duplicateTool', { name: tool.name }))
    seen.add(tool.name)
    if (!TOOL_RESPONSE_TYPES.includes(tool.responseType)) throw new Error(t('mcp.errors.invalidResponseType'))
    // Une réponse JSON peut dépendre des arguments : elle n'est vérifiée qu'à l'appel.
    parseSchema(tool.inputSchema, tool.name)
  }
  const uris = new Set()
  for (const resource of resources) {
    if (!String(resource.uri ?? '').trim()) throw new Error(t('mcp.errors.emptyUri'))
    if (uris.has(resource.uri)) throw new Error(t('mcp.errors.duplicateResource', { uri: resource.uri }))
    uris.add(resource.uri)
  }
  const names = new Set()
  for (const prompt of prompts) {
    if (!String(prompt.name ?? '').trim()) throw new Error(t('mcp.errors.emptyPromptName'))
    if (names.has(prompt.name)) throw new Error(t('mcp.errors.duplicatePrompt', { name: prompt.name }))
    names.add(prompt.name)
  }
}

/**
 * Serveur MCP simulé : outils, ressources et prompts décrits dans la configuration. La réponse d'un
 * outil est un gabarit (`{{argument}}`) rendu en texte, en JSON (structuredContent) ou en erreur
 * d'exécution (isError). Le catalogue se modifie à chaud ; les défauts sont injectés par le simulateur.
 */
export class McpSimServer {
  /** Appels par outil depuis le démarrage. */
  calls = new Map()

  constructor({ onStatus = () => {}, onLog = () => {} } = {}) {
    this.onStatus = onStatus
    this.endpoint = new McpEndpoint({
      handler: this.handler(),
      onStatus: (status) => onStatus(this.decorate(status)),
      onLog
    })
  }

  get config() {
    return this.endpoint.config
  }

  get running() {
    return !!this.endpoint.server
  }

  decorate(status) {
    return { ...status, calls: Object.fromEntries(this.calls) }
  }

  status() {
    return this.decorate(this.endpoint.status())
  }

  logs() {
    return this.endpoint.logs()
  }

  clearLogs() {
    return this.endpoint.clearLogs()
  }

  async start(input) {
    const config = { ...DEFAULT_SERVER_CONFIG, ...input }
    validateCatalog(config)
    this.calls.clear()
    await this.endpoint.start(config)
    return this.status()
  }

  async stop() {
    await this.endpoint.stop()
    return this.status()
  }

  /** Catalogue et informations du serveur modifiés à chaud (sessions ouvertes conservées). */
  setCatalog(patch) {
    if (!this.running) throw new Error(t('errors.notStarted'))
    validateCatalog({ ...this.config, ...patch })
    this.endpoint.update(patch)
    this.endpoint.log('info', t('mcp.log.catalogUpdated'))
    return this.status()
  }

  setFaults(faults) {
    this.endpoint.setFaults(faults)
  }

  handler() {
    const config = () => this.config
    return {
      info: () => ({ name: config().serverName || 'sulfur-mcp-sim', version: config().serverVersion || '1.0.0' }),
      instructions: () => config().instructions || undefined,
      tools: () =>
        config().tools.map((tool) => ({
          name: tool.name,
          ...(tool.title ? { title: tool.title } : {}),
          description: tool.description ?? '',
          inputSchema: parseSchema(tool.inputSchema, tool.name)
        })),
      callTool: (name, args) => {
        const tool = config().tools.find((x) => x.name === name)
        if (!tool) throw new RpcError(RPC_ERRORS.invalidParams, `Unknown tool: ${name}`)
        this.calls.set(name, (this.calls.get(name) ?? 0) + 1)
        const text = fillTemplate(tool.response, args)
        if (tool.responseType === 'error') return { content: [{ type: 'text', text }], isError: true }
        if (tool.responseType === 'json') {
          let structured
          try {
            structured = JSON.parse(text)
          } catch (err) {
            return {
              content: [{ type: 'text', text: t('mcp.errors.invalidJsonResponse', { message: err.message }) }],
              isError: true
            }
          }
          return { content: [{ type: 'text', text: JSON.stringify(structured) }], structuredContent: structured }
        }
        return { content: [{ type: 'text', text }] }
      },
      resources: () =>
        config().resources.map((r) => ({ uri: r.uri, name: r.name || r.uri, mimeType: r.mimeType || 'text/plain' })),
      readResource: (uri) => {
        const resource = config().resources.find((r) => r.uri === uri)
        if (!resource) throw new RpcError(RPC_ERRORS.resourceNotFound, `Resource not found: ${uri}`, { uri })
        return { contents: [{ uri, mimeType: resource.mimeType || 'text/plain', text: resource.text ?? '' }] }
      },
      prompts: () =>
        config().prompts.map((p) => ({
          name: p.name,
          description: p.description ?? '',
          arguments: promptArguments(p.arguments).map((name) => ({ name, required: true }))
        })),
      getPrompt: (name, args) => {
        const prompt = config().prompts.find((p) => p.name === name)
        if (!prompt) throw new RpcError(RPC_ERRORS.invalidParams, `Unknown prompt: ${name}`)
        const missing = promptArguments(prompt.arguments).filter((a) => args?.[a] === undefined)
        if (missing.length) throw new RpcError(RPC_ERRORS.invalidParams, `Missing arguments: ${missing.join(', ')}`)
        return {
          description: prompt.description ?? '',
          messages: [{ role: 'user', content: { type: 'text', text: fillTemplate(prompt.text, args) } }]
        }
      }
    }
  }
}
