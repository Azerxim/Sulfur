import { isPlainObject, parsePointKey, t } from '@azerxim/sulfur-sdk'
import { NODE_TYPES, nodeOutputs } from '@modules/simulator/shared/flows'

const SIMULATOR = 'simulator'

/** Flux au plus, nœuds au plus par flux et messages de débogage renvoyés au plus. */
export const MAX_FLOWS = 50
export const MAX_NODES = 300
export const MAX_DEBUG = 200

/** Placement des nœuds sans position : grille de COLUMNS colonnes. */
const COLUMNS = 6
const STEP_X = 200
const STEP_Y = 120
const ORIGIN = { x: 40, y: 60 }

/** Rôle de chaque type de nœud, pour l'IA (configuration : voir `defaults`). */
const NODE_HELP = {
  inject:
    'Sends { payload, topic }: manually (trigger_flow_node), once at deploy (once) and/or every `repeat` seconds. ' +
    'payloadType: number, string, boolean, json or timestamp; payload: its value as text.',
  watch:
    'Sends { payload, topic: point, previous } each time the point value changes (polled every `interval` ms); ' +
    'initial: also send the first value.',
  read: 'Sets msg.payload to the current value of the point, then forwards the message.',
  write: 'Writes msg.payload (source "msg") or `value` (source "fixed") to the point, then forwards the message.',
  delay: 'Forwards each message after `duration` seconds.',
  ramp:
    'Moves the point from `from` (empty: current value) to `to` (empty: msg.payload) over `duration` seconds, ' +
    'then forwards the message. A new message replaces the ramp in progress.',
  fault:
    'Activates (action "on") or clears ("off") a fault of the simulator fault table (`fault`: its id); action ' +
    '"msg": msg.payload truthy activates it. Faults activated by flows are cleared when flows stop or redeploy.',
  switch:
    'Routes the message by `property` (default payload): one output per rule { op, value, value2 }, ops eq, neq, ' +
    'lt, lte, gt, gte, between (value..value2), true, false, else. checkAll: every matching rule, otherwise the first.',
  scale: 'Maps msg.payload linearly from [inMin, inMax] to [outMin, outMax]; clamp and round optional.',
  counter: 'Adds `step` to a counter (from `initial`) for each message and sends it; msg.reset resets it.',
  filter: 'Only forwards messages whose payload changed (by at least `deadband` for numbers).',
  function:
    'JavaScript body of `function (msg) { … }` (code): return a message, an array (one entry per output, ' +
    '`outputs` outputs) or null. node.send, node.status, node.warn, context, flow and global are available. ' +
    'Limited to 1 s per message.',
  generator:
    'Sends a simulated value every `interval` ms: simulation sine, ramp, random or toggle between min and max ' +
    '(period in seconds). msg.payload false / true pauses / resumes it; autostart: running at deploy.',
  debug: 'Shows msg.payload (property "payload") or the whole message ("msg") in the debug log (get_flow_debug).'
}

const fail = (key, params) => {
  throw new Error(t(`aiControl.errors.${key}`, params))
}

/** Identifiant donné (texte non vide) ou nouveau. */
function idOf(value) {
  if (typeof value === 'number') return String(value)
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 100) : crypto.randomUUID()
}

/**
 * Table des défauts du simulateur reçue de l'IA : [{ id, name, module, type, params, points, duration }]
 * (points : clés `<module>/<id>` ou identifiants locaux, enregistrés en identifiants locaux).
 */
export function normalizeFaults(list) {
  if (!Array.isArray(list)) fail('invalidFault', { index: 0 })
  const ids = new Set()
  return list.map((fault, index) => {
    if (!isPlainObject(fault) || typeof fault.module !== 'string' || typeof fault.type !== 'string') {
      fail('invalidFault', { index: index + 1 })
    }
    const id = idOf(fault.id)
    if (ids.has(id)) fail('duplicateId', { id })
    ids.add(id)
    const duration = Number(fault.duration ?? 0)
    return {
      id,
      name: String(fault.name ?? fault.type),
      module: fault.module,
      type: fault.type,
      params: isPlainObject(fault.params) ? fault.params : {},
      points: (Array.isArray(fault.points) ? fault.points : []).map((key) => {
        const text = String(key)
        if (!text.includes('/')) return text
        const { moduleId, id: point } = parsePointKey(text)
        if (moduleId !== fault.module) fail('invalidFault', { index: index + 1 })
        return point
      }),
      duration: Number.isFinite(duration) && duration > 0 ? duration : 0
    }
  })
}

/**
 * Flux reçus de l'IA, vérifiés et complétés (identifiants, positions, réglages par défaut des nœuds) :
 * format du simulateur (voir `shared/flows.js` du module simulator).
 *  - `faultIds` : défauts de la table que les nœuds « défaut » peuvent désigner ;
 *  - `allowCode` : nœuds fonction acceptés tels quels ; sinon, seuls ceux déjà dans l'éditeur, inchangés
 *    (`existingCode` : id du nœud → code), car leur code s'exécute dans Sulfur.
 */
export function normalizeFlows(list, { faultIds = new Set(), allowCode = false, existingCode = new Map() } = {}) {
  if (!Array.isArray(list)) fail('flowFormat', { index: 0 })
  if (list.length > MAX_FLOWS) fail('tooManyFlows', { flows: MAX_FLOWS, nodes: MAX_NODES })
  const flowIds = new Set()
  const nodeIds = new Set()
  return list.map((flow, f) => {
    if (!isPlainObject(flow)) fail('flowFormat', { index: f + 1 })
    const nodesIn = flow.nodes ?? []
    const wiresIn = flow.wires ?? []
    if (!Array.isArray(nodesIn) || !Array.isArray(wiresIn)) fail('flowFormat', { index: f + 1 })
    if (nodesIn.length > MAX_NODES) fail('tooManyFlows', { flows: MAX_FLOWS, nodes: MAX_NODES })
    const id = idOf(flow.id)
    if (flowIds.has(id)) fail('duplicateId', { id })
    flowIds.add(id)

    const nodes = nodesIn.map((node, i) => {
      const def = isPlainObject(node) ? NODE_TYPES[node.type] : null
      if (!def) fail('unknownNodeType', { type: String(node?.type) })
      const nodeId = idOf(node.id)
      // Le simulateur adresse les nœuds par leur seul identifiant, tous flux confondus.
      if (nodeIds.has(nodeId)) fail('duplicateId', { id: nodeId })
      nodeIds.add(nodeId)
      const config = { ...structuredClone(def.defaults), ...(isPlainObject(node.config) ? node.config : {}) }
      if (node.type === 'fault' && config.fault && !faultIds.has(config.fault)) {
        fail('unknownFlowFault', { node: nodeId, fault: String(config.fault) })
      }
      if (node.type === 'function' && !allowCode && existingCode.get(nodeId) !== config.code) {
        fail('flowCode', { node: nodeId })
      }
      return {
        id: nodeId,
        type: node.type,
        name: String(node.name ?? ''),
        x: Number.isFinite(node.x) ? node.x : ORIGIN.x + (i % COLUMNS) * STEP_X,
        y: Number.isFinite(node.y) ? node.y : ORIGIN.y + Math.floor(i / COLUMNS) * STEP_Y,
        config
      }
    })

    const byId = new Map(nodes.map((node) => [node.id, node]))
    const wireIds = new Set()
    const wires = wiresIn.map((wire) => {
      const source = byId.get(wire?.source)
      const target = byId.get(wire?.target)
      const port = Number(wire?.port ?? 0)
      const ok =
        source &&
        target &&
        NODE_TYPES[target.type].inputs > 0 &&
        Number.isInteger(port) &&
        port >= 0 &&
        port < nodeOutputs(source)
      if (!ok) {
        fail('badWire', { flow: id, source: String(wire?.source), target: String(wire?.target), port: String(port) })
      }
      let wireId = idOf(wire.id)
      if (wireIds.has(wireId)) wireId = crypto.randomUUID()
      wireIds.add(wireId)
      return { id: wireId, source: source.id, port, target: target.id }
    })
    return { id, name: String(flow.name ?? ''), disabled: !!flow.disabled, nodes, wires }
  })
}

/** Catalogue des types de nœuds pour l'IA. */
export function flowNodeTypes() {
  return Object.entries(NODE_TYPES).map(([type, def]) => ({
    type,
    category: def.category,
    inputs: def.inputs,
    outputs:
      typeof def.outputs === 'function' ? (type === 'switch' ? 'one per rule' : 'config.outputs (1-10)') : def.outputs,
    defaults: def.defaults,
    description: NODE_HELP[type] ?? ''
  }))
}

/**
 * Flux du simulateur pour le pilotage IA. Les flux de l'éditeur (section `flows`) et la table des
 * défauts (section `faults`) sont modifiés comme par l'interface (`transfer.setSection`, diffusé à
 * l'interface) ; le déploiement et le pilotage passent par les canaux `simulator:flows:*`.
 */
export function createFlowServices({ host, transfer }) {
  function simulator() {
    if (!host.active.has(SIMULATOR) || !host.hasChannel(`${SIMULATOR}:flows:state`)) fail('noSimulator')
    return host.configs.get(SIMULATOR)?.get() ?? {}
  }
  const call = (action, ...args) => host.call(`${SIMULATOR}:${action}`, ...args)

  /** État d'exécution résumé : flux déployés, et nœuds en erreur (code invalide, point manquant…). */
  async function runtime() {
    const state = await call('flows:state')
    const statuses = await call('flows:nodeStatus')
    const errors = Object.entries(statuses ?? {})
      .filter(([, status]) => status?.fill === 'red')
      .map(([node, status]) => ({ node, error: status.text }))
    return { running: !!state.running, deployedAt: state.deployedAt, deployed: state.flows ?? [], errors }
  }

  return {
    nodeTypes: () => {
      simulator()
      return flowNodeTypes()
    },

    async get() {
      const config = simulator()
      const flows = config.flows ?? []
      const { deployed, ...state } = await runtime()
      // Flux de l'éditeur modifiés depuis le dernier déploiement : à redéployer.
      return {
        flows,
        faults: config.faults ?? [],
        ...state,
        upToDate: JSON.stringify(deployed) === JSON.stringify(flows)
      }
    },

    /** Remplace les flux de l'éditeur (et la table des défauts si `faults` est donné), sans les déployer. */
    set(list, faults, { allowCode = false } = {}) {
      const config = simulator()
      const replaceFaults = faults !== undefined && faults !== null
      const table = replaceFaults ? normalizeFaults(faults) : (config.faults ?? [])
      const existingCode = new Map(
        (config.flows ?? [])
          .flatMap((flow) => flow.nodes ?? [])
          .filter((node) => node.type === 'function')
          .map((node) => [node.id, node.config?.code])
      )
      const flows = normalizeFlows(list, { faultIds: new Set(table.map((f) => f.id)), allowCode, existingCode })
      if (replaceFaults) transfer.setSection(SIMULATOR, 'faults', table)
      transfer.setSection(SIMULATOR, 'flows', flows)
      return { flows, faults: table }
    },

    /** Déploie les flux de l'éditeur (bouton Déployer) et les démarre. */
    async deploy() {
      const config = simulator()
      await call('flows:deploy', config.flows ?? [])
      const { deployed, ...state } = await runtime()
      return { ...state, flows: deployed.length }
    },

    async stop() {
      simulator()
      await call('flows:stop')
      const { deployed, ...state } = await runtime()
      return { ...state, flows: deployed.length }
    },

    async restart() {
      simulator()
      await call('flows:restart')
      const { deployed, ...state } = await runtime()
      return { ...state, flows: deployed.length }
    },

    async trigger(nodeId) {
      simulator()
      await call('flows:inject', String(nodeId ?? ''))
      return { triggered: nodeId }
    },

    /** Messages de débogage postérieurs à `after` (identifiant), les `limit` derniers, et statuts des nœuds. */
    async debug(after = 0, limit = 50) {
      simulator()
      const log = (await call('flows:debug')) ?? []
      const max = Math.min(MAX_DEBUG, Math.max(1, Number(limit) || 50))
      const messages = log.filter((m) => m.id > (Number(after) || 0)).slice(-max)
      const state = await call('flows:state')
      return {
        running: !!state.running,
        messages,
        lastId: log.at(-1)?.id ?? 0,
        statuses: (await call('flows:nodeStatus')) ?? {}
      }
    }
  }
}
