import { parsePointKey, pointKey } from '@azerxim/sulfur-sdk'
import { DEFAULT_CONTROL_CONFIG, RPC_ERRORS } from '../shared/constants'
import { t } from '../shared/i18n'
import { McpEndpoint, RpcError } from './endpoint'

/** Points renvoyés au plus par list_points, valeurs lues au plus par read_points. */
export const MAX_POINTS = 500
export const MAX_READ = 200
/** Défauts actifs au plus, et durée maximale d'un défaut (s). */
export const MAX_FAULTS = 50
export const MAX_FAULT_DURATION = 3600

const INSTRUCTIONS =
  'Sulfur is a desktop simulator of industrial and IT protocols (OPC UA, Modbus, S7, MQTT, HTTP…). ' +
  'Each module publishes data points identified by a key "<module>/<instance>:<point>". ' +
  'Call list_modules, then list_points to discover keys, read_points to read current values and ' +
  'write_point to change a writable value. A value is null when its server is stopped or its client disconnected. ' +
  'When enabled, inject_fault makes a simulated server misbehave (delay, no response, connection cut, ' +
  'protocol error…) to test how clients react; always clear the faults you injected (clear_faults) when done.'

const json = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value })
const failure = (message) => ({ content: [{ type: 'text', text: message }], isError: true })

/** Réglages par défaut d'un type de défaut (comme le simulateur). */
function defaultParams(type, spec) {
  if (type === 'delay') return { ms: 500 }
  if (type === 'exception') return { code: spec?.codes?.[0]?.value, scope: 'all' }
  if (spec?.codes?.length) return { code: spec.codes[0].value }
  return {}
}

/**
 * Serveur MCP de pilotage : expose à une IA les points de données publiés par les modules actifs
 * (`peers()`, contrat `points.js` du SDK), en lecture et, si autorisé, en écriture ; il peut aussi
 * injecter des défauts dans les modules (`setFaults`), avec une durée facultative. L'hôte des modules
 * réunit ces défauts à ceux du simulateur : aucun n'efface les autres.
 */
export class McpControlServer {
  /** id -> { def: { id, module, type, params, points }, until, timer } */
  faults = new Map()
  nextFault = 1

  constructor({ peers, onStatus = () => {}, onLog = () => {}, onFaults = () => {} }) {
    this.peers = peers
    this.onFaults = onFaults
    this.endpoint = new McpEndpoint({ handler: this.handler(), onStatus, onLog })
  }

  get config() {
    return this.endpoint.config
  }

  status() {
    return this.endpoint.status()
  }

  logs() {
    return this.endpoint.logs()
  }

  clearLogs() {
    return this.endpoint.clearLogs()
  }

  start(input) {
    return this.endpoint.start({ ...DEFAULT_CONTROL_CONFIG, ...input })
  }

  /** Arrêt du serveur : les défauts injectés par l'IA sont retirés. */
  async stop() {
    await this.clearFaults().catch(() => {})
    return this.endpoint.stop()
  }

  /** Jeton et autorisations modifiés à chaud ; interdire les défauts retire ceux en cours. */
  async setSettings(patch) {
    if (patch?.allowFaults === false) await this.clearFaults().catch(() => {})
    return this.endpoint.update(patch)
  }

  peer(moduleId) {
    const peer = this.peers().find((p) => p.id === moduleId)
    if (!peer) throw new Error(t('mcp.errors.unknownModule', { id: moduleId }))
    return peer.api
  }

  modules() {
    return this.peers().map(({ id, api }) => ({
      id,
      name: api.name,
      points: api.points().length,
      faultTypes: (api.faultTypes?.() ?? []).map((f) => ({
        type: f.type,
        ...(f.codes?.length ? { codes: f.codes.map((c) => c.value) } : {}),
        ...(f.points ? { points: true } : {})
      }))
    }))
  }

  points({ module, writable, search } = {}) {
    const needle = String(search ?? '').toLowerCase()
    const all = this.peers()
      .filter((p) => !module || p.id === module)
      .flatMap(({ id, api }) =>
        api.points().map((p) => ({
          key: pointKey(id, p.id),
          module: id,
          group: p.group,
          name: p.name,
          dataType: p.dataType,
          writable: !!p.writable
        }))
      )
      .filter((p) => writable === undefined || p.writable === !!writable)
      .filter((p) => !needle || `${p.key} ${p.name} ${p.group}`.toLowerCase().includes(needle))
    if (module) this.peer(module)
    return { points: all.slice(0, MAX_POINTS), total: all.length, truncated: all.length > MAX_POINTS }
  }

  read(keys) {
    if (!Array.isArray(keys) || !keys.length) throw new Error(t('mcp.errors.noKeys'))
    if (keys.length > MAX_READ) throw new Error(t('mcp.errors.tooManyKeys', { max: MAX_READ }))
    const values = {}
    for (const [moduleId, moduleKeys] of Map.groupBy(keys.map(String), (key) => parsePointKey(key).moduleId)) {
      const read = this.peer(moduleId).read(moduleKeys.map((key) => parsePointKey(key).id))
      for (const key of moduleKeys) values[key] = read[parsePointKey(key).id] ?? null
    }
    return values
  }

  async write(key, value) {
    if (!this.config?.allowWrite) throw new Error(t('mcp.errors.writeDisabled'))
    const { moduleId, id } = parsePointKey(String(key ?? ''))
    const api = this.peer(moduleId)
    if (!api.write) throw new Error(t('errors.readOnlyPoint', { id: key }))
    await api.write(id, value)
    return { key, value: api.read([id])[id] ?? null }
  }

  // --- Défauts ---------------------------------------------------------------------

  /** Défauts injectés par ce serveur, encore actifs. */
  activeFaults() {
    return [...this.faults.values()].map(({ def, until }) => ({
      ...def,
      points: def.points.map((id) => pointKey(def.module, id)),
      until: until ? new Date(until).toISOString() : null
    }))
  }

  faultsChanged() {
    this.onFaults(this.activeFaults())
  }

  /** Transmet à un module la liste des défauts que ce serveur lui injecte. */
  async applyFaults(moduleId) {
    const faults = [...this.faults.values()].map((e) => e.def).filter((def) => def.module === moduleId)
    await this.peer(moduleId).setFaults?.(faults.map(({ id, type, params, points }) => ({ id, type, params, points })))
  }

  /**
   * Injecte un défaut : `{ module, type, params?, points?, duration? }` ; `points` : clés de points du
   * module visé (tous ses points si absent), `duration` en secondes (0 ou absent : jusqu'au retrait).
   */
  async injectFault({ module, type, params, points, duration } = {}) {
    if (!this.config?.allowFaults) throw new Error(t('mcp.errors.faultsDisabled'))
    if (this.faults.size >= MAX_FAULTS) throw new Error(t('mcp.errors.tooManyFaults', { max: MAX_FAULTS }))
    const api = this.peer(String(module ?? ''))
    const spec = (api.faultTypes?.() ?? []).find((f) => f.type === type)
    if (!spec) {
      const types = (api.faultTypes?.() ?? []).map((f) => f.type).join(', ') || '—'
      throw new Error(t('mcp.errors.unsupportedFault', { type: String(type), module, types }))
    }
    const merged = { ...defaultParams(type, spec), ...(params && typeof params === 'object' ? params : {}) }
    if (spec.codes?.length && !spec.codes.some((c) => String(c.value) === String(merged.code))) {
      throw new Error(
        t('mcp.errors.invalidFaultCode', {
          code: String(merged.code),
          codes: spec.codes.map((c) => c.value).join(', ')
        })
      )
    }
    if (spec.codes?.length) merged.code = spec.codes.find((c) => String(c.value) === String(merged.code)).value
    if (type === 'delay' && !(Number(merged.ms) > 0)) throw new Error(t('mcp.errors.invalidDelay'))
    const keys = Array.isArray(points) ? points.map(String) : []
    if (keys.length && !spec.points) throw new Error(t('mcp.errors.faultWithoutPoints', { type }))
    const local = keys.map((key) => {
      const parsed = parsePointKey(key)
      if (parsed.moduleId !== module) throw new Error(t('mcp.errors.pointOutsideModule', { key, module }))
      return parsed.id
    })
    const seconds = Number(duration ?? 0)
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > MAX_FAULT_DURATION) {
      throw new Error(t('mcp.errors.invalidDuration', { max: MAX_FAULT_DURATION }))
    }

    const def = { id: `mcp-${this.nextFault++}`, module, type, params: merged, points: local }
    const entry = { def, until: seconds ? Date.now() + seconds * 1000 : null, timer: null }
    if (seconds) entry.timer = setTimeout(() => this.clearFaults(def.id).catch(() => {}), seconds * 1000)
    this.faults.set(def.id, entry)
    try {
      await this.applyFaults(module)
    } catch (err) {
      clearTimeout(entry.timer)
      this.faults.delete(def.id)
      throw err
    }
    this.endpoint.log('warn', t('mcp.log.faultInjected', { id: def.id, type, module }))
    this.faultsChanged()
    return this.activeFaults().find((f) => f.id === def.id)
  }

  /** Retire un défaut (`id`) ou tous ceux de ce serveur ; retourne les identifiants retirés. */
  async clearFaults(id) {
    const entries = [...this.faults.values()].filter((e) => !id || e.def.id === id)
    if (id && !entries.length) throw new Error(t('mcp.errors.unknownFault', { id }))
    for (const entry of entries) {
      clearTimeout(entry.timer)
      this.faults.delete(entry.def.id)
    }
    for (const moduleId of new Set(entries.map((e) => e.def.module))) {
      // Module arrêté entre-temps : ses défauts sont déjà oubliés par l'hôte.
      await this.applyFaults(moduleId).catch(() => {})
    }
    if (entries.length) {
      this.endpoint.log('info', t('mcp.log.faultsCleared', { ids: entries.map((e) => e.def.id).join(', ') }))
      this.faultsChanged()
    }
    return entries.map((e) => e.def.id)
  }

  // --- Outils MCP ------------------------------------------------------------------

  tools() {
    const tools = [
      {
        name: 'list_modules',
        title: 'List Sulfur modules',
        description:
          'Active Sulfur modules that publish data points, with their point count and injectable fault types ' +
          '(codes: accepted values of params.code; points: the fault can target some points only).',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true }
      },
      {
        name: 'list_points',
        title: 'List data points',
        description: `Data points published by the modules (at most ${MAX_POINTS}). Use the returned "key" with read_points and write_point.`,
        inputSchema: {
          type: 'object',
          properties: {
            module: { type: 'string', description: 'Module id (from list_modules); all modules if omitted' },
            writable: { type: 'boolean', description: 'Only writable (true) or read-only (false) points' },
            search: { type: 'string', description: 'Case-insensitive text found in the key, name or group' }
          }
        },
        annotations: { readOnlyHint: true }
      },
      {
        name: 'read_points',
        title: 'Read data points',
        description: `Current values of data points (at most ${MAX_READ} keys). null: value unavailable.`,
        inputSchema: {
          type: 'object',
          properties: { keys: { type: 'array', items: { type: 'string' }, description: 'Point keys' } },
          required: ['keys']
        },
        annotations: { readOnlyHint: true }
      }
    ]
    if (this.config?.allowWrite) {
      tools.push({
        name: 'write_point',
        title: 'Write a data point',
        description: 'Writes the value of a writable data point (for example a simulated server variable).',
        inputSchema: {
          type: 'object',
          properties: {
            key: { type: 'string', description: 'Point key' },
            value: { description: 'New value (number, boolean or string, matching the point data type)' }
          },
          required: ['key', 'value']
        },
        annotations: { readOnlyHint: false, destructiveHint: false }
      })
    }
    if (this.config?.allowFaults) {
      tools.push(
        {
          name: 'list_faults',
          title: 'List injected faults',
          description:
            'Faults currently injected through this server, with their id and end time (null: until cleared).',
          inputSchema: { type: 'object', properties: {} },
          annotations: { readOnlyHint: true }
        },
        {
          name: 'inject_fault',
          title: 'Inject a fault',
          description:
            'Makes a module misbehave to test its clients. Types: delay (params.ms), noResponse, cut (connection closed), ' +
            'exception and badStatus (params.code, see list_modules), kissOfDeath (NTP), freeze (values frozen). ' +
            'Returns the fault id for clear_faults.',
          inputSchema: {
            type: 'object',
            properties: {
              module: { type: 'string', description: 'Module id (from list_modules)' },
              type: { type: 'string', description: 'Fault type supported by the module' },
              params: {
                type: 'object',
                description: 'Fault settings: { "ms": 2000 } for delay, { "code": … } for exception / badStatus',
                properties: { ms: { type: 'number' }, code: {} }
              },
              points: {
                type: 'array',
                items: { type: 'string' },
                description: 'Point keys of that module the fault applies to (all if omitted)'
              },
              duration: {
                type: 'number',
                description: `Seconds before the fault is cleared automatically (0 or omitted: until cleared, max ${MAX_FAULT_DURATION})`
              }
            },
            required: ['module', 'type']
          },
          annotations: { readOnlyHint: false, destructiveHint: false }
        },
        {
          name: 'clear_faults',
          title: 'Clear faults',
          description: 'Clears one injected fault (id) or all faults injected through this server.',
          inputSchema: {
            type: 'object',
            properties: { id: { type: 'string', description: 'Fault id; all faults if omitted' } }
          },
          annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
        }
      )
    }
    return tools
  }

  handler() {
    return {
      info: () => ({ name: 'sulfur', version: '1.0.0' }),
      instructions: () => INSTRUCTIONS,
      tools: () => this.tools(),
      callTool: async (name, args) => {
        if (!this.tools().some((tool) => tool.name === name)) {
          throw new RpcError(RPC_ERRORS.invalidParams, `Unknown tool: ${name}`)
        }
        // Erreurs d'exécution renvoyées comme résultat (isError) : l'IA peut corriger son appel.
        try {
          switch (name) {
            case 'list_modules':
              return json({ modules: this.modules() })
            case 'list_points':
              return json(this.points(args))
            case 'read_points':
              return json({ values: this.read(args.keys) })
            case 'write_point':
              return json(await this.write(args.key, args.value))
            case 'list_faults':
              return json({ faults: this.activeFaults() })
            case 'inject_fault':
              return json(await this.injectFault(args))
            case 'clear_faults':
              return json({ cleared: await this.clearFaults(args.id) })
          }
        } catch (err) {
          return failure(err.message)
        }
      }
    }
  }
}
