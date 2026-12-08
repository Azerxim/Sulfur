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
  'protocol error…) to test how clients react; always clear the faults you injected (clear_faults) when done. ' +
  'When enabled, the instance tools manage the servers and clients of each module (list_instances, ' +
  'create_instance, set_instance_config, start_instance, stop_instance…) and export_config / import_config ' +
  'save or restore the configuration of every module. Admin tools enable or disable modules (list_all_modules, ' +
  'set_module_enabled) and update Sulfur (check_update, download_update, install_update: Sulfur restarts). ' +
  'Flow tools build and run simulator flows (Node-RED-like nodes wired together that write points, ramp values, ' +
  'trigger faults…): list_flow_nodes, get_flows, set_flows, deploy_flows (needed for edits to take effect), ' +
  'trigger_flow_node, get_flow_debug, stop_flows.'

const json = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value })
const failure = (message) => ({ content: [{ type: 'text', text: message }], isError: true })

const MODULE_ARG = { type: 'string', description: 'Module id (from list_instances or list_all_modules)' }
const INSTANCE_ARG = { type: 'string', description: 'Instance id (from list_instances)' }
const instanceSchema = (properties = {}, required = []) => ({
  type: 'object',
  properties: { module: MODULE_ARG, instance: INSTANCE_ARG, ...properties },
  required: ['module', 'instance', ...required]
})
const EMPTY_SCHEMA = { type: 'object', properties: {} }

/**
 * Outils de gestion (réglage allowManage) : instances des modules et configuration.
 * `services.instances` et `services.config` : voir createControlServices (process principal).
 */
const MANAGE_TOOLS = [
  {
    name: 'list_instances',
    title: 'List module instances',
    description:
      'Servers, clients… of the modules (instances), with their state and endpoint. "startable": start_instance ' +
      'can start it. Also returns the roles each module accepts for create_instance.',
    inputSchema: { type: 'object', properties: { module: { ...MODULE_ARG, description: 'Only this module' } } },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'create_instance',
    title: 'Create an instance',
    description: 'Adds an instance (server, client…) to a module; role: one of the roles given by list_instances.',
    inputSchema: {
      type: 'object',
      properties: {
        module: MODULE_ARG,
        role: { type: 'string', description: 'Instance role, e.g. server or client' },
        name: { type: 'string', description: 'Display name (default: "<Role> <n>")' }
      },
      required: ['module', 'role']
    },
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  {
    name: 'rename_instance',
    title: 'Rename an instance',
    description: 'Changes the display name of an instance.',
    inputSchema: instanceSchema({ name: { type: 'string' } }, ['name']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
  },
  {
    name: 'remove_instance',
    title: 'Remove an instance',
    description: 'Deletes a stopped instance and its settings.',
    inputSchema: instanceSchema(),
    annotations: { readOnlyHint: false, destructiveHint: true }
  },
  {
    name: 'get_instance_config',
    title: 'Read instance settings',
    description:
      'Saved settings of an instance, by section (the main section is named after its role, e.g. "server"). ' +
      'Sections absent here use the module defaults.',
    inputSchema: instanceSchema(),
    annotations: { readOnlyHint: true }
  },
  {
    name: 'set_instance_config',
    title: 'Change instance settings',
    description:
      'Changes the saved settings of an instance (port, address, points…). By default the given object is merged ' +
      'into the section (top-level keys replaced); merge=false replaces the whole section. A running instance ' +
      'keeps its settings until it is restarted (stop_instance then start_instance).',
    inputSchema: instanceSchema(
      {
        section: { type: 'string', description: 'Section name (default: the instance role)' },
        config: { description: 'Settings (an object, merged into the section unless merge is false)' },
        merge: { type: 'boolean', description: 'Merge into the existing section (default true)' }
      },
      ['config']
    ),
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  {
    name: 'start_instance',
    title: 'Start an instance',
    description: 'Starts a server or connects a client with its saved settings (as its Start / Connect button).',
    inputSchema: instanceSchema(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
  },
  {
    name: 'stop_instance',
    title: 'Stop an instance',
    description: 'Stops a server or disconnects a client.',
    inputSchema: instanceSchema(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
  },
  {
    name: 'export_config',
    title: 'Export the configuration',
    description:
      'Configuration of every module (instances and their settings), in the Sulfur configuration file format. ' +
      'Keep the returned "bundle" to restore it with import_config.',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: true }
  },
  {
    name: 'import_config',
    title: 'Import a configuration',
    description:
      'Replaces the configuration of the modules found in a bundle produced by export_config (or a Sulfur ' +
      'configuration file). Refused while a server or client is running: stop them first.',
    inputSchema: {
      type: 'object',
      properties: { bundle: { type: 'object', description: 'Configuration bundle ({ format: "sulfur-config", … })' } },
      required: ['bundle']
    },
    annotations: { readOnlyHint: false, destructiveHint: true }
  }
]

/** Outils d'administration (réglage allowAdmin) : activation des modules et mises à jour. */
const ADMIN_TOOLS = [
  {
    name: 'list_all_modules',
    title: 'List all modules',
    description:
      'Every Sulfur module, enabled or not. "switchable": set_module_enabled can change it; "busy": it has a ' +
      'running server or client (it cannot be disabled).',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: true }
  },
  {
    name: 'set_module_enabled',
    title: 'Enable or disable a module',
    description: 'Enables or disables a module (refused for a module with a running server or client).',
    inputSchema: {
      type: 'object',
      properties: { module: MODULE_ARG, enabled: { type: 'boolean' } },
      required: ['module', 'enabled']
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
  },
  {
    name: 'get_update_status',
    title: 'Update status',
    description:
      'Current version and update state: idle, checking, available (version), not-available, downloading ' +
      '(progress %), downloaded, error.',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: true }
  },
  {
    name: 'check_update',
    title: 'Check for updates',
    description: 'Looks for a newer Sulfur release.',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: true, openWorldHint: true }
  },
  {
    name: 'download_update',
    title: 'Download the update',
    description: 'Starts downloading the available update; follow its progress with get_update_status.',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true }
  },
  {
    name: 'install_update',
    title: 'Install the update',
    description:
      'Installs the downloaded update: Sulfur quits, installs it and restarts. This MCP server is unavailable ' +
      'meanwhile; reconnect afterwards.',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: false, destructiveHint: true }
  }
]

const FLOWS_ARG = {
  type: 'array',
  description:
    'Every flow of the editor (replaces them all): [{ id, name, disabled, nodes: [{ id, type, name, x, y, ' +
    'config }], wires: [{ source, port, target }] }]. Missing ids and positions are generated, missing config ' +
    'fields take the node defaults. Point keys as in list_points.',
  items: { type: 'object' }
}

/**
 * Outils des flux du simulateur (réglage allowFlows ; nœuds fonction nouveaux ou modifiés : allowFlowCode).
 * `services.flows` : voir createFlowServices (process principal).
 */
const FLOW_TOOLS = [
  {
    name: 'list_flow_nodes',
    title: 'List flow node types',
    description:
      'Node types of the simulator flows: inputs, outputs, default config and what each one does. A message ' +
      '{ payload, topic, … } travels from a node output to the nodes wired to it.',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: true }
  },
  {
    name: 'get_flows',
    title: 'Read the simulator flows',
    description:
      'Flows of the simulator editor, its fault table (ids used by fault nodes), whether flows are running, ' +
      'nodes in error, and upToDate: false when the editor changed since the last deploy.',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: true }
  },
  {
    name: 'set_flows',
    title: 'Edit the simulator flows',
    description:
      'Replaces the flows of the simulator editor (read them first with get_flows and send them all back). ' +
      'Optionally replaces the fault table too. Does not deploy: call deploy_flows afterwards.',
    inputSchema: {
      type: 'object',
      properties: {
        flows: FLOWS_ARG,
        faults: {
          type: 'array',
          description:
            'Fault table (replaces it): [{ id, name, module, type, params, points, duration }], as for inject_fault',
          items: { type: 'object' }
        }
      },
      required: ['flows']
    },
    annotations: { readOnlyHint: false, destructiveHint: true }
  },
  {
    name: 'deploy_flows',
    title: 'Deploy the simulator flows',
    description:
      'Deploys the editor flows and starts them (stops the previous ones and the faults they activated). ' +
      'Returns the nodes in error.',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
  },
  {
    name: 'stop_flows',
    title: 'Stop the simulator flows',
    description: 'Stops the deployed flows and clears the faults they activated (they stay deployed).',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
  },
  {
    name: 'restart_flows',
    title: 'Restart the simulator flows',
    description: 'Restarts the deployed flows (as deployed, without the editor changes not yet deployed).',
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  {
    name: 'trigger_flow_node',
    title: 'Trigger an inject node',
    description: 'Fires an inject node of the running flows, as its button in the editor.',
    inputSchema: {
      type: 'object',
      properties: { node: { type: 'string', description: 'Id of an inject node' } },
      required: ['node']
    },
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  {
    name: 'get_flow_debug',
    title: 'Read the flow debug log',
    description:
      'Messages of the debug nodes and node errors (newest last), and the status shown under each node. ' +
      'Pass the returned lastId as "after" to get only newer messages.',
    inputSchema: {
      type: 'object',
      properties: {
        after: { type: 'number', description: 'Only messages with a greater id' },
        limit: { type: 'number', description: 'Most recent messages returned (default 50, max 200)' }
      }
    },
    annotations: { readOnlyHint: true }
  }
]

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

  /** Services de l'application (instances, configuration, modules, mises à jour), fournis après le chargement. */
  services = null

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
    // Sans services (Sulfur en cours de démarrage), ces outils ne sont pas proposés.
    if (this.config?.allowManage && this.services) tools.push(...MANAGE_TOOLS)
    if (this.config?.allowAdmin && this.services) tools.push(...ADMIN_TOOLS)
    if (this.config?.allowFlows && this.services?.flows) tools.push(...FLOW_TOOLS)
    return tools
  }

  /** Outils de gestion, d'administration et des flux (services de l'application). */
  async callService(name, args) {
    const { instances, config, modules, updates, flows } = this.services
    switch (name) {
      case 'list_instances': {
        const list = await instances.list(args.module)
        const ids = args.module ? [args.module] : [...new Set(list.map((i) => i.module))]
        const roles = {}
        for (const id of ids) roles[id] = await instances.roles(id)
        return { instances: list, roles }
      }
      case 'create_instance':
        return instances.create(args.module, args.role, args.name)
      case 'rename_instance':
        return instances.rename(args.module, args.instance, args.name)
      case 'remove_instance':
        return instances.remove(args.module, args.instance)
      case 'get_instance_config':
        return instances.getConfig(args.module, args.instance)
      case 'set_instance_config':
        return instances.setConfig(args.module, args.instance, args.section, args.config, args.merge !== false)
      case 'start_instance':
        return { status: await instances.start(args.module, args.instance) }
      case 'stop_instance':
        return { status: await instances.stop(args.module, args.instance) }
      case 'export_config':
        return config.export()
      case 'import_config':
        return config.import(args.bundle)
      case 'list_all_modules':
        return { modules: modules.list() }
      case 'set_module_enabled':
        return modules.setEnabled(args.module, args.enabled !== false)
      case 'get_update_status':
        return updates.state()
      case 'check_update':
        return updates.check()
      case 'download_update':
        return updates.download()
      case 'install_update':
        return updates.install()
      case 'list_flow_nodes':
        return { nodes: flows.nodeTypes() }
      case 'get_flows':
        return flows.get()
      case 'set_flows':
        return flows.set(args.flows, args.faults, { allowCode: !!this.config?.allowFlowCode })
      case 'deploy_flows':
        return flows.deploy()
      case 'stop_flows':
        return flows.stop()
      case 'restart_flows':
        return flows.restart()
      case 'trigger_flow_node':
        return flows.trigger(args.node)
      case 'get_flow_debug':
        return flows.debug(args.after, args.limit)
    }
    return null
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
            default: {
              const result = await this.callService(name, args ?? {})
              // Actions qui changent Sulfur : notées dans le journal du pilotage.
              const tool = this.tools().find((item) => item.name === name)
              if (!tool?.annotations?.readOnlyHint) this.endpoint.log('info', t('mcp.log.adminCall', { tool: name }))
              return json(result ?? {})
            }
          }
        } catch (err) {
          return failure(err.message)
        }
      }
    }
  }
}
