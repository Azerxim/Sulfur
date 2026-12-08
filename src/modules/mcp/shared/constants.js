import { builtinManifest } from '@modules/builtin'
export const MCP_MODULE = builtinManifest({
  id: 'mcp',
  name: 'MCP',
  description: 'Serveurs MCP simulés, pilotage de Sulfur par une IA et client MCP (HTTP Streamable)'
})

/** Versions du protocole MCP prises en charge, de la plus récente à la plus ancienne. */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']
export const LATEST_PROTOCOL_VERSION = PROTOCOL_VERSIONS[0]

/** Codes d'erreur JSON-RPC 2.0 (et MCP). */
export const RPC_ERRORS = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  resourceNotFound: -32002
}

/** Codes proposés pour le défaut « exception » (erreur JSON-RPC renvoyée à la place du résultat). */
export const EXCEPTION_CODES = [RPC_ERRORS.internal, RPC_ERRORS.invalidParams, RPC_ERRORS.methodNotFound]

/** Codes proposés pour le défaut « badStatus » (réponse HTTP en erreur). */
export const HTTP_STATUS_CODES = [500, 503, 429, 401]

/** Réponse d'un outil simulé : texte, JSON (structuredContent) ou erreur d'exécution (isError). */
export const TOOL_RESPONSE_TYPES = ['text', 'json', 'error']

export const MAX_LOG = 300

/** Serveur simulé d'exemple : un outil, une ressource et un prompt. */
export const DEFAULT_SERVER_CONFIG = {
  host: '127.0.0.1',
  port: 3100,
  path: '/mcp',
  /** Jeton « Bearer » exigé des clients (vide : pas d'authentification). */
  token: '',
  serverName: 'sulfur-mcp-sim',
  serverVersion: '1.0.0',
  instructions: '',
  tools: [
    {
      name: 'get_temperature',
      title: 'Temperature',
      description: 'Measured temperature of a zone',
      inputSchema: JSON.stringify(
        { type: 'object', properties: { zone: { type: 'string' } }, required: ['zone'] },
        null,
        2
      ),
      responseType: 'text',
      response: 'Zone {{zone}}: 21.5 °C'
    }
  ],
  resources: [
    { uri: 'sulfur://example/readme', name: 'readme', mimeType: 'text/plain', text: 'Resource simulated by Sulfur.' }
  ],
  prompts: [
    {
      name: 'summarize',
      description: 'Summarize a text',
      arguments: 'text',
      text: 'Summarize this text in three bullet points: {{text}}'
    }
  ]
}

/**
 * Serveur de pilotage (service de l'application, Paramètres → Pilotage IA) : local uniquement par
 * défaut, écriture des points et injection de défauts autorisées.
 */
export const DEFAULT_CONTROL_CONFIG = {
  host: '127.0.0.1',
  port: 3200,
  path: '/mcp',
  token: '',
  allowWrite: true,
  allowFaults: true,
  // Instances (création, réglages, démarrage, arrêt) et import / export de la configuration.
  allowManage: false,
  // Activation des modules et mises à jour de Sulfur.
  allowAdmin: false,
  // Flux du simulateur (modification, déploiement, pilotage).
  allowFlows: false,
  // Nœuds fonction écrits par l'IA : leur code JavaScript s'exécute dans Sulfur.
  allowFlowCode: false
}

export const DEFAULT_CLIENT_CONFIG = {
  url: 'http://127.0.0.1:3100/mcp',
  token: '',
  timeout: 10000
}
