import dns from 'dns'
import fs from 'fs'
import net from 'net'
import path from 'path'
import { randomUUID } from 'crypto'
import { resolveAddress } from '@modules/s7/shared/address'
import { decodeValue, encodeValue, parseInput, toBoolean } from '@modules/s7/shared/codec'
import {
  ADDRESS_AREAS,
  API_DLL,
  DEFAULT_API_ROOT,
  DEFAULT_POLL_INTERVAL,
  DEFAULT_REMOTE_PORT,
  OPERATION_TIMEOUTS,
  TEXT_TYPES
} from '../shared/constants'
import { BULK_OPERATIONS, isNumericType } from '../shared/bulk'
import { connectionId, connectionLabel, instanceRef } from '../shared/connections'
import { expandTags } from '../shared/tags'
import { t } from '../shared/i18n'
import { PlcsimBridge } from './bridge'

/** Rafraîchissement de la liste des instances (états, adresses IP). */
const INSTANCES_INTERVAL = 1000
/** Délai d'une lecture groupée des surveillances. */
const READ_TIMEOUT = 10_000
/** Délai d'une modification groupée : base, plus une marge par variable. */
const bulkTimeout = (count) => 20_000 + count * 20

/** Message d'une erreur renvoyée par le pont pour un élément ({ error, code }). */
const itemError = (result) =>
  result.code ? t(`plcsim.runtimeErrors.${result.code}`, null, result.error) : result.error
const failed = (result) => result && result.error !== undefined && result.error !== null

/** Libellés des champs d'une adresse IP (messages d'erreur). */
const IP_FIELDS = {
  ip: 'plcsim.instances.address',
  mask: 'plcsim.instances.mask',
  gateway: 'plcsim.instances.gateway'
}

const versionKey = (name) => name.split('.').map((n) => Number(n) || 0)
const compareVersions = (a, b) => {
  const [x, y] = [versionKey(a), versionKey(b)]
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0)
  return 0
}

/** Dossier de la version la plus récente de l'API sous `root` (sous-dossiers 3.0, 4.0…), ou null. */
export function detectApiPath(root = DEFAULT_API_ROOT, fsImpl = fs) {
  let entries
  try {
    entries = fsImpl.readdirSync(root, { withFileTypes: true })
  } catch {
    return null
  }
  const versions = entries
    .filter((e) => e.isDirectory() && /^\d+(\.\d+)*$/.test(e.name))
    .map((e) => e.name)
    .sort(compareVersions)
    .reverse()
  for (const version of versions) {
    const dir = path.join(root, version)
    if (fsImpl.existsSync(path.join(dir, API_DLL.x64)) || fsImpl.existsSync(path.join(dir, API_DLL.x86))) return dir
  }
  return null
}

/**
 * Chemin transmis au pont : DLL indiquée, dossier qui la contient, dossier racine de l'API (la
 * version la plus récente est choisie) ou, si rien n'est indiqué, installation par défaut.
 */
export function resolveApiPath(input, fsImpl = fs) {
  const value = String(input ?? '').trim()
  if (!value) {
    const found = detectApiPath(DEFAULT_API_ROOT, fsImpl)
    if (!found) throw new Error(t('plcsim.errors.apiNotFound', { path: DEFAULT_API_ROOT }))
    return found
  }
  let stat
  try {
    stat = fsImpl.statSync(value)
  } catch {
    throw new Error(t('plcsim.errors.pathNotFound', { path: value }))
  }
  if (stat.isFile()) return value
  if (fsImpl.existsSync(path.join(value, API_DLL.x64)) || fsImpl.existsSync(path.join(value, API_DLL.x86))) return value
  const found = detectApiPath(value, fsImpl)
  if (!found) throw new Error(t('plcsim.errors.apiNotFound', { path: value }))
  return found
}

/**
 * Runtime Manager distant : { host, ip, port }. L'API n'accepte qu'une adresse IPv4 : un nom de PC
 * est résolu ici.
 */
export async function resolveRemote({ remoteHost, remotePort } = {}, lookup = dns.promises.lookup) {
  const host = String(remoteHost ?? '').trim()
  if (!host) throw new Error(t('plcsim.errors.missingHost'))
  const port = Number(remotePort)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(t('plcsim.errors.invalidPort', { value: remotePort }))
  if (net.isIPv4(host)) return { host, ip: host, port }
  try {
    const { address } = await lookup(host, { family: 4 })
    return { host, ip: address, port }
  } catch {
    throw new Error(t('plcsim.errors.unknownHost', { host }))
  }
}

/** Type d'appel par nom d'une variable de la table : type primitif, ou chaîne. */
export function tagType(tag) {
  if (['String', 'WString'].includes(tag.dataType)) return tag.dataType
  return tag.primitive
}

/** Valeur saisie convertie pour une écriture par nom. */
function tagValue(type, value) {
  if (type === 'Bool') return toBoolean(value)
  if (TEXT_TYPES.includes(type)) return String(value ?? '')
  const n = Number(typeof value === 'boolean' ? Number(value) : value)
  if (!Number.isFinite(n) || String(value).trim() === '') throw new Error(t('errors.invalidNumber', { value }))
  return ['Float', 'Double'].includes(type) ? n : Math.round(n)
}

/** Adresse d'une surveillance (zones I, Q, M uniquement). */
function areaAddress(text, dataType, length) {
  const address = resolveAddress(text, dataType, length)
  if (!ADDRESS_AREAS.includes(address.area)) throw new Error(t('plcsim.errors.areaOnly', { address: address.text }))
  return address
}

/** Connexion telle que publiée dans l'état du module. */
const describeConnection = (c) => ({
  id: c.id,
  mode: c.mode,
  label: c.label,
  host: c.host,
  port: c.port,
  ip: c.remote?.ip ?? null,
  connected: !!c.bridge,
  connecting: c.connecting,
  error: c.error,
  info: c.info,
  instances: c.instances.length
})

/**
 * Pilotage de S7-PLCSIM Advanced par son API Simulation Runtime, au travers de ponts PowerShell :
 * un par Runtime Manager joint, celui de ce PC et ceux de PC distants, simultanément. Instances
 * (création, mise sous tension, RUN / STOP, effacement général, adresse IP), table des variables
 * (gardée pour tous les onglets), surveillances publiées comme points pour le simulateur et les
 * courbes, modifications groupées (la dernière peut être annulée).
 *
 * Une instance est désignée par sa référence (`instanceRef` : son nom sur ce PC, « PC/nom » sur un
 * PC distant) ; un simple nom est accepté s'il ne désigne qu'une instance (surveillances créées
 * avant les connexions multiples). Une surveillance désigne une variable par son nom symbolique
 * (`kind: 'tag'`) ou une adresse d'entrée, de sortie ou de mémento (`kind: 'address'`).
 */
export class PlcsimManager {
  /** Connexions par identifiant (`connectionId`) : pont, informations de l'API, instances. */
  connections = new Map()
  /** Instances de toutes les connexions, avec `connection` et `ref`. */
  instances = []
  apiPath = null
  /** Dernier échec de connexion ou dernière perte de connexion. */
  error = null
  watches = new Map()
  /** Dernière lecture par surveillance : id -> { value, error, time } */
  last = new Map()
  pollInterval = DEFAULT_POLL_INTERVAL
  pollTimer = null
  instancesTimer = null
  polling = false
  /** Tables des variables lues, par référence d'instance (partagées par les onglets). */
  tagTables = new Map()
  /** Dernière modification groupée : { instance, operation, time, items: [{ name, type, value }] } (valeurs d'avant). */
  lastBulk = null

  constructor({
    dataDir,
    scriptSource,
    platform = process.platform,
    createBridge = (options) => new PlcsimBridge(options),
    lookup,
    onStatus = () => {},
    onData = () => {},
    onWatches = () => {}
  }) {
    this.dataDir = dataDir
    this.scriptSource = scriptSource
    this.platform = platform
    // API installée avec PLCSIM Advanced ; sinon, la connexion demande le dossier des DLL.
    this.apiDetected = platform === 'win32' && !!detectApiPath()
    this.createBridge = createBridge
    this.lookup = lookup
    this.onStatus = onStatus
    this.onData = onData
    this.onWatches = onWatches
  }

  /** Connexions dont le pont est démarré. */
  open() {
    return [...this.connections.values()].filter((c) => c.bridge)
  }

  /** Pont de la première connexion ouverte (une seule connexion : celle-ci). */
  get bridge() {
    return this.open()[0]?.bridge ?? null
  }

  status() {
    const all = [...this.connections.values()]
    const open = all.filter((c) => c.bridge)
    return {
      supported: this.platform === 'win32',
      apiDetected: this.apiDetected,
      connected: open.length > 0,
      connecting: all.some((c) => c.connecting),
      apiPath: this.apiPath,
      connections: all.map(describeConnection),
      // Informations de l'API (types de CPU…), communes aux connexions.
      info: open[0]?.info ?? null,
      remote: open.length === 1 ? open[0].remote : null,
      error: this.error,
      instances: this.instances,
      pollInterval: this.pollInterval,
      watches: [...this.watches.values()],
      bulkUndo: this.lastBulk
        ? {
            instance: this.lastBulk.instance,
            instances: this.lastBulk.entries.map((e) => e.instance),
            operation: this.lastBulk.operation,
            // Variables distinctes modifiées (sur l'ensemble des instances).
            count: new Set(this.lastBulk.entries.flatMap((e) => e.items.map((i) => i.name))).size,
            time: this.lastBulk.time
          }
        : null
    }
  }

  emit() {
    this.onStatus(this.status())
  }

  // --- Connexions aux Runtime Managers ----------------------------------------------------------

  /** Script du pont, écrit avec une marque d'ordre d'octets (Windows PowerShell 5.1 lit sinon de l'ANSI). */
  writeScript() {
    const scriptPath = path.join(this.dataDir, 'bridge.ps1')
    const content = `\uFEFF${this.scriptSource}`
    let current = null
    try {
      current = fs.readFileSync(scriptPath, 'utf8')
    } catch {
      // Premier lancement.
    }
    if (current !== content) {
      fs.mkdirSync(this.dataDir, { recursive: true })
      fs.writeFileSync(scriptPath, content, 'utf8')
    }
    return scriptPath
  }

  /**
   * Ouvre une connexion : Runtime Manager de ce PC (`mode: 'local'`), ou celui d'un autre PC dont le
   * port est ouvert (`mode: 'remote'`, `remoteHost`, `remotePort`). Les connexions déjà ouvertes
   * restent ouvertes : plusieurs PC peuvent être joints à la fois.
   */
  async connect({ apiPath, mode = 'local', ...options } = {}) {
    if (this.platform !== 'win32') throw new Error(t('plcsim.errors.windowsOnly'))
    const target = { mode: mode === 'remote' ? 'remote' : 'local', host: options.remoteHost, port: options.remotePort }
    const id = connectionId(target)
    const existing = this.connections.get(id)
    if (existing?.bridge || existing?.connecting) return this.status()
    const conn = {
      id,
      mode: target.mode,
      label: connectionLabel(target),
      host: target.mode === 'remote' ? String(target.host ?? '').trim() : '',
      port: target.mode === 'remote' ? Number(target.port) || DEFAULT_REMOTE_PORT : null,
      remote: null,
      bridge: null,
      info: null,
      error: null,
      connecting: true,
      instances: [],
      refreshing: null
    }
    this.connections.set(id, conn)
    this.error = null
    this.emit()
    try {
      const resolved = resolveApiPath(apiPath)
      const remote = target.mode === 'remote' ? await resolveRemote(options, this.lookup) : null
      const bridge = this.createBridge({ scriptPath: this.writeScript(), apiPath: resolved, remote })
      const info = await bridge.start()
      // Déconnectée pendant le démarrage du pont.
      if (this.connections.get(id) !== conn) {
        await bridge.stop().catch(() => {})
        return this.status()
      }
      bridge.on('exit', (err) => {
        if (conn.bridge === bridge) this.lost(conn, err.message)
      })
      Object.assign(conn, { bridge, info, remote })
      this.apiPath = resolved
      await this.refreshInstances(conn).catch(() => {})
      this.startTimers()
      return this.status()
    } catch (err) {
      conn.error = err.message
      this.error = err.message
      throw err
    } finally {
      conn.connecting = false
      this.emit()
    }
  }

  /** Ferme une connexion (`id`), ou toutes. Les instances continuent de tourner dans PLCSim Advanced. */
  async disconnect(id) {
    const all = id === undefined || id === null
    const targets = all ? [...this.connections.values()] : [this.connections.get(id)].filter(Boolean)
    const bridges = targets.map((c) => c.bridge).filter(Boolean)
    for (const conn of targets) {
      this.connections.delete(conn.id)
      this.forget(conn)
    }
    if (all) this.error = null
    this.changed()
    await Promise.all(bridges.map((b) => b.stop().catch(() => {})))
    this.emit()
    return this.status()
  }

  /** Pont arrêté de lui-même (connexion distante perdue, PowerShell arrêté). */
  lost(conn, message) {
    this.forget(conn)
    conn.error = message
    this.error = message
    this.changed()
    this.emit()
  }

  forget(conn) {
    for (const inst of conn.instances) this.tagTables.delete(inst.ref)
    conn.bridge = null
    conn.info = null
    conn.remote = null
    conn.instances = []
  }

  /** Après l'ouverture ou la fermeture d'une connexion : instances, tables et lectures. */
  changed() {
    this.rebuildInstances()
    if (!this.open().length) {
      this.stopTimers()
      this.last.clear()
    }
  }

  startTimers() {
    if (!this.instancesTimer) this.instancesTimer = setInterval(() => this.refreshAll(), INSTANCES_INTERVAL)
    if (!this.pollTimer) this.startPolling()
  }

  stopTimers() {
    clearInterval(this.pollTimer)
    clearInterval(this.instancesTimer)
    this.pollTimer = null
    this.instancesTimer = null
  }

  /** Appel au pont d'une connexion. */
  callOn(conn, method, params, timeout) {
    if (!conn?.bridge) return Promise.reject(new Error(t('plcsim.errors.notConnected')))
    return conn.bridge.call(method, params, timeout)
  }

  /** Appel au pont de la connexion d'une instance. */
  callFor(instance, method, params, timeout) {
    return this.callOn(this.connections.get(instance.connection), method, params, timeout)
  }

  // --- Instances ------------------------------------------------------------------------------

  rebuildInstances() {
    this.instances = [...this.connections.values()].flatMap((c) => c.instances)
    // Table des variables d'une instance hors tension ou disparue : à relire.
    for (const ref of [...this.tagTables.keys()]) {
      const inst = this.instances.find((i) => i.ref === ref)
      if (!inst || inst.state === 'Off') this.tagTables.delete(ref)
    }
  }

  refreshAll() {
    return Promise.all(this.open().map((c) => this.refreshInstances(c).catch(() => {})))
  }

  /**
   * Relit la liste des instances d'une connexion. `force` : après une opération, attend un
   * rafraîchissement lancé après elle (celui qui serait en cours peut renvoyer l'état d'avant).
   */
  async refreshInstances(conn, { force = false } = {}) {
    if (!conn?.bridge) return conn?.instances ?? []
    if (conn.refreshing) {
      if (!force) return conn.instances
      await conn.refreshing.catch(() => {})
    }
    const bridge = conn.bridge
    const promise = this.callOn(conn, 'instances').then((list) => {
      if (conn.bridge !== bridge) return conn.instances
      const instances = (list ?? []).map((i) => ({
        ...i,
        connection: conn.id,
        host: conn.label,
        ref: instanceRef(conn, i.name)
      }))
      if (JSON.stringify(instances) !== JSON.stringify(conn.instances)) {
        conn.instances = instances
        this.rebuildInstances()
        this.emit()
      }
      return instances
    })
    conn.refreshing = promise
    try {
      return await promise
    } finally {
      if (conn.refreshing === promise) conn.refreshing = null
    }
  }

  /** Instance par sa référence, ou par son nom s'il est unique ; null si inconnue. */
  findInstance(ref) {
    const exact = this.instances.find((i) => i.ref === ref)
    if (exact) return exact
    const named = this.instances.filter((i) => i.name === ref)
    return named.length === 1 ? named[0] : null
  }

  /** Instance enregistrée (voir `findInstance`). */
  instance(ref) {
    const found = this.findInstance(ref)
    if (!found) throw new Error(t('plcsim.errors.unknownInstance', { name: ref }))
    return found
  }

  /** Nouvelle instance sur une connexion (`connection` : son identifiant ; par défaut, la première ouverte). */
  async createInstance({ name, cpuType, connection } = {}) {
    const conn = connection ? this.connections.get(connection) : this.open()[0]
    if (!conn?.bridge) throw new Error(t('plcsim.errors.notConnected'))
    const clean = String(name ?? '').trim()
    if (!clean) throw new Error(t('plcsim.errors.emptyName'))
    if (conn.instances.some((i) => i.name === clean)) throw new Error(t('plcsim.errors.duplicateName', { name: clean }))
    await this.callOn(conn, 'create', { name: clean, cpuType: cpuType || null })
    await this.refreshInstances(conn, { force: true })
    return this.status()
  }

  /** Opération sur une instance : powerOn, powerOff, run, stop, memoryReset, unregister. */
  async operate(ref, operation) {
    if (!(operation in OPERATION_TIMEOUTS) && operation !== 'unregister')
      throw new Error(t('plcsim.errors.unknownOperation', { operation }))
    const inst = this.instance(ref)
    const conn = this.connections.get(inst.connection)
    const timeout = OPERATION_TIMEOUTS[operation] ?? 30_000
    const result = await this.callOn(conn, operation, { id: inst.id, timeout }, timeout + 30_000)
    if (['powerOff', 'memoryReset', 'unregister'].includes(operation)) this.tagTables.delete(inst.ref)
    await this.refreshInstances(conn, { force: true }).catch(() => {})
    // Mise sous tension : l'API renvoie un code (OK, ou un avertissement de licence par exemple).
    if (typeof result === 'string' && result !== 'OK')
      return { warning: t(`plcsim.runtimeErrors.${result}`, null, result) }
    return { warning: null }
  }

  async setIp(ref, { interface: index = 0, ip, mask, gateway } = {}) {
    const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
    for (const [field, value] of Object.entries({ ip, mask, gateway: gateway || '0.0.0.0' })) {
      const m = ipv4.exec(String(value ?? '').trim())
      if (!m || m.slice(1).some((n) => Number(n) > 255))
        throw new Error(t('plcsim.errors.invalidIp', { field: t(IP_FIELDS[field]), value }))
    }
    const inst = this.instance(ref)
    const conn = this.connections.get(inst.connection)
    await this.callOn(conn, 'setIp', {
      id: inst.id,
      interface: Number(index) || 0,
      ip,
      mask,
      gateway: gateway || '0.0.0.0'
    })
    await this.refreshInstances(conn, { force: true }).catch(() => {})
    return this.status()
  }

  /**
   * Table des variables d'une instance (programme chargé depuis TIA Portal) : structures traversées,
   * tableaux développés. Gardée pour les autres onglets : `cachedOnly` renvoie la dernière lue (ou
   * null) sans interroger l'API. { instance, hmiOnly, truncated, time, tags }
   */
  async tags(ref, { hmiOnly = true, cachedOnly = false } = {}) {
    if (cachedOnly) {
      const inst = this.findInstance(ref)
      return (inst && this.tagTables.get(inst.ref)) ?? null
    }
    const inst = this.instance(ref)
    const entries = (await this.callFor(inst, 'tags', { id: inst.id, hmiOnly }, 60_000)) ?? []
    const { tags, truncated } = expandTags(entries)
    const table = {
      instance: inst.ref,
      hmiOnly: !!hmiOnly,
      truncated,
      time: new Date().toISOString(),
      tags: tags.map((tag) => ({ ...tag, type: tagType(tag) }))
    }
    this.tagTables.set(inst.ref, table)
    return table
  }

  // --- Surveillances ----------------------------------------------------------------------------

  /** Surveillance validée : { instance, kind: 'tag', name, type } ou { instance, kind: 'address', address, dataType }. */
  buildWatch(item) {
    const instance = String(item.instance ?? '').trim()
    if (!instance) throw new Error(t('plcsim.errors.noInstance'))
    if (item.kind === 'address') {
      const address = areaAddress(item.address, item.dataType, item.length)
      return {
        id: item.id ?? randomUUID(),
        instance,
        kind: 'address',
        address: address.text,
        dataType: item.dataType,
        length: address.length,
        label: item.label || ''
      }
    }
    const name = String(item.name ?? '').trim()
    if (!name) throw new Error(t('plcsim.errors.emptyTag'))
    return {
      id: item.id ?? randomUUID(),
      instance,
      kind: 'tag',
      name,
      type: item.type || 'Double',
      dataType: item.dataType || item.type,
      label: item.label || ''
    }
  }

  /** Ajoute une surveillance. */
  addWatch(item) {
    return this.addWatches([item], { skipExisting: false })
  }

  /**
   * Ajoute des surveillances (toutes valides, sinon aucune). `skipExisting` : une variable déjà
   * surveillée sur la même instance n'est pas ajoutée une seconde fois.
   */
  addWatches(items = [], { skipExisting = true } = {}) {
    const watches = (Array.isArray(items) ? items : []).map((item) => this.buildWatch(item))
    const key = (w) => `${w.instance}\u0000${w.kind}\u0000${w.kind === 'address' ? w.address : w.name}`
    const existing = new Set([...this.watches.values()].map(key))
    for (const watch of watches) {
      if (skipExisting && existing.has(key(watch))) continue
      existing.add(key(watch))
      this.watches.set(watch.id, watch)
    }
    this.onWatches([...this.watches.values()])
    this.emit()
    this.poll()
    return this.status()
  }

  removeWatch(id) {
    return this.removeWatches([id])
  }

  removeWatches(ids = []) {
    for (const id of Array.isArray(ids) ? ids : []) {
      this.watches.delete(id)
      this.last.delete(id)
    }
    this.onWatches([...this.watches.values()])
    this.emit()
    return this.status()
  }

  /** Surveillances enregistrées, restaurées au démarrage (les entrées invalides sont ignorées). */
  restoreWatches(list = []) {
    for (const item of Array.isArray(list) ? list : []) {
      if (!item?.id || !item.instance) continue
      if (item.kind === 'address') {
        try {
          areaAddress(item.address, item.dataType, item.length)
        } catch {
          continue
        }
      } else if (!item.name) continue
      this.watches.set(item.id, item)
    }
  }

  setPollInterval(ms) {
    const n = Number(ms)
    if (!Number.isFinite(n) || n < 100) throw new Error(t('plcsim.errors.minPoll'))
    this.pollInterval = n
    if (this.open().length) this.startPolling()
    this.emit()
    return this.status()
  }

  startPolling() {
    clearInterval(this.pollTimer)
    this.pollTimer = setInterval(() => this.poll(), this.pollInterval)
  }

  /** Lit toutes les surveillances : une requête par connexion, en parallèle. */
  async poll() {
    if (this.polling || !this.watches.size || !this.open().length) return
    this.polling = true
    try {
      const time = new Date().toISOString()
      const watches = [...this.watches.values()]
      const batches = new Map()
      const plan = watches.map((w) => {
        const instance = this.findInstance(w.instance)
        if (!instance) return { error: t('plcsim.errors.unknownInstance', { name: w.instance }) }
        if (instance.state === 'Off') return { error: t('plcsim.errors.instanceOff', { name: w.instance }) }
        const conn = this.connections.get(instance.connection)
        if (!batches.has(conn)) batches.set(conn, [])
        const items = batches.get(conn)
        if (w.kind === 'address') {
          const address = areaAddress(w.address, w.dataType, w.length)
          items.push({
            id: instance.id,
            kind: 'area',
            area: address.area,
            offset: address.offset,
            length: address.size
          })
          return { conn, index: items.length - 1, address }
        }
        items.push({ id: instance.id, kind: 'tag', name: w.name, type: w.type })
        return { conn, index: items.length - 1 }
      })
      const results = new Map()
      await Promise.all(
        [...batches].map(async ([conn, items]) => {
          try {
            results.set(conn, (await this.callOn(conn, 'read', { items }, READ_TIMEOUT)) ?? [])
          } catch (err) {
            results.set(
              conn,
              items.map(() => ({ error: err.message }))
            )
          }
        })
      )
      watches.forEach((w, i) => {
        const step = plan[i]
        if (step.error) return this.received({ id: w.id, value: null, error: step.error, time })
        const result = results.get(step.conn)?.[step.index] ?? {}
        if (failed(result)) return this.received({ id: w.id, value: null, error: itemError(result), time })
        let value = result.value
        if (step.address) {
          try {
            value = decodeValue(value ?? [], step.address.dataType, {
              bit: step.address.bit ?? 0,
              length: step.address.length
            })
          } catch (err) {
            return this.received({ id: w.id, value: null, error: err.message, time })
          }
        }
        this.received({ id: w.id, value, error: null, time })
      })
    } finally {
      this.polling = false
    }
  }

  received(data) {
    if (this.watches.has(data.id)) this.last.set(data.id, data)
    this.onData(data)
  }

  /** Écrit une valeur dans la variable ou à l'adresse d'une surveillance. */
  async writeWatch(id, value) {
    const watch = this.watches.get(id)
    if (!watch) throw new Error(t('plcsim.errors.unknownWatch'))
    const instance = this.instance(watch.instance)
    if (watch.kind === 'address') {
      const address = areaAddress(watch.address, watch.dataType, watch.length)
      const parsed = parseInput(value, watch.dataType)
      if (watch.dataType === 'Bool') {
        await this.callFor(instance, 'writeBit', {
          id: instance.id,
          area: address.area,
          offset: address.offset,
          bit: address.bit,
          value: parsed
        })
      } else {
        const bytes = [...encodeValue(parsed, watch.dataType, address.length)]
        await this.callFor(instance, 'writeArea', {
          id: instance.id,
          area: address.area,
          offset: address.offset,
          bytes
        })
      }
      return parsed
    }
    const parsed = tagValue(watch.type, value)
    await this.callFor(instance, 'write', { id: instance.id, name: watch.name, type: watch.type, value: parsed })
    return parsed
  }

  // --- Modifications groupées ---------------------------------------------------------------------

  /** Valeurs de variables d'une instance, en une requête : [{ name, value, error }]. */
  async bulkRead(ref, items = []) {
    const inst = this.instance(ref)
    const list = (Array.isArray(items) ? items : []).map((i) => ({ name: String(i.name), type: i.type }))
    if (!list.length) return []
    const results =
      (await this.callFor(
        inst,
        'read',
        { items: list.map((i) => ({ id: inst.id, kind: 'tag', name: i.name, type: i.type })) },
        bulkTimeout(list.length)
      )) ?? []
    return list.map((item, k) => {
      const result = results[k] ?? {}
      return failed(result)
        ? { name: item.name, value: null, error: itemError(result) }
        : { name: item.name, value: result.value ?? null, error: null }
    })
  }

  /**
   * Écrit des valeurs déjà converties ({ index, name, type, value }) en une requête : les écritures
   * en échec sont reportées dans `results` (par `index`). Renvoie les écritures réussies.
   */
  async writeItems(inst, writes, results) {
    if (!writes.length) return []
    const items = writes.map(({ name, type, value }) => ({ name, type, value }))
    let out
    try {
      out = (await this.callFor(inst, 'writeMany', { id: inst.id, items }, bulkTimeout(items.length))) ?? []
    } catch (err) {
      out = items.map(() => ({ error: err.message }))
    }
    const done = []
    writes.forEach((w, k) => {
      if (failed(out[k])) results[w.index] = { name: w.name, value: null, error: itemError(out[k]) }
      else done.push(w)
    })
    this.poll()
    return done
  }

  /**
   * Modification groupée de variables d'une instance : `set` (valeur de chaque élément), `toggle`
   * (booléens inversés) ou `add` (valeur de l'élément ajoutée à la valeur actuelle). Les valeurs
   * d'avant sont lues pour pouvoir annuler (`bulkUndo`). Une erreur sur une variable n'empêche pas
   * les autres : [{ name, value, error }] dans l'ordre des éléments.
   *
   * `allInstances` : les variables (désignées par leur nom) sont aussi écrites sur toutes les autres
   * instances sous tension, de tous les PC connectés ; `toggle` et `add` partent de la valeur de
   * chaque instance. Chaque résultat porte alors le détail `instances` : [{ instance, value, error }]
   * (l'instance `ref` en premier), `value` et `error` restant ceux de l'instance `ref`.
   */
  async bulkWrite(ref, { operation = 'set', items = [], allInstances = false } = {}) {
    if (!BULK_OPERATIONS.includes(operation)) throw new Error(t('plcsim.errors.unknownOperation', { operation }))
    const inst = this.instance(ref)
    const list = (Array.isArray(items) ? items : []).map((i) => ({
      name: String(i.name),
      type: i.type,
      value: i.value
    }))
    if (!list.length) return list.map((item) => ({ name: item.name, value: null, error: null }))

    const targets = allInstances
      ? [inst, ...this.instances.filter((i) => i.ref !== inst.ref && i.state !== 'Off')]
      : [inst]
    const outcomes = await Promise.all(
      targets.map((target) =>
        this.bulkWriteOn(target, operation, list).catch((err) => ({
          results: list.map((item) => ({ name: item.name, value: null, error: err.message })),
          undo: []
        }))
      )
    )
    const entries = outcomes.map((o, k) => ({ instance: targets[k].ref, items: o.undo })).filter((e) => e.items.length)
    if (entries.length) {
      this.lastBulk = { instance: inst.ref, operation, time: new Date().toISOString(), entries }
      this.emit()
    }
    if (targets.length === 1) return outcomes[0].results
    return outcomes[0].results.map((result, k) => ({
      ...result,
      instances: outcomes.map((o, n) => ({
        instance: targets[n].ref,
        value: o.results[k].value,
        error: o.results[k].error
      }))
    }))
  }

  /** Modification groupée sur une instance (voir `bulkWrite`) : { results, undo }. */
  async bulkWriteOn(inst, operation, list) {
    const results = list.map((item) => ({ name: item.name, value: null, error: null }))
    const previous = await this.bulkRead(inst.ref, list)
    const writes = []
    list.forEach((item, k) => {
      try {
        let value
        if (operation === 'toggle') {
          if (item.type !== 'Bool') throw new Error(t('plcsim.errors.boolOnly'))
          if (previous[k].error) throw new Error(previous[k].error)
          value = !previous[k].value
        } else if (operation === 'add') {
          if (!isNumericType(item.type)) throw new Error(t('plcsim.errors.numericOnly'))
          const delta = tagValue('Double', item.value)
          if (previous[k].error) throw new Error(previous[k].error)
          value = tagValue(item.type, Number(previous[k].value) + delta)
        } else {
          value = tagValue(item.type, item.value)
        }
        results[k].value = value
        writes.push({ index: k, name: item.name, type: item.type, value })
      } catch (err) {
        results[k].error = err.message
      }
    })

    const done = await this.writeItems(inst, writes, results)
    const undo = done
      .filter((w) => !previous[w.index].error && previous[w.index].value !== null)
      .map((w) => ({ name: w.name, type: w.type, value: previous[w.index].value }))
    return { results, undo }
  }

  /**
   * Annule la dernière modification groupée : les variables reprennent leur valeur d'avant, sur
   * chaque instance modifiée. [{ name, value, error }] ; avec plusieurs instances, chaque résultat
   * porte aussi le détail `instances` (voir `bulkWrite`).
   */
  async bulkUndo() {
    const last = this.lastBulk
    if (!last) throw new Error(t('plcsim.errors.nothingToUndo'))
    const outcomes = await Promise.all(
      last.entries.map(async (entry) => {
        const results = entry.items.map((item) => ({ name: item.name, value: null, error: null }))
        const inst = this.findInstance(entry.instance)
        if (!inst) {
          const error = t('plcsim.errors.unknownInstance', { name: entry.instance })
          return results.map((r) => ({ ...r, error }))
        }
        const writes = []
        entry.items.forEach((item, k) => {
          try {
            const value = tagValue(item.type, item.value)
            results[k].value = value
            writes.push({ index: k, name: item.name, type: item.type, value })
          } catch (err) {
            results[k].error = err.message
          }
        })
        await this.writeItems(inst, writes, results)
        return results
      })
    )
    this.lastBulk = null
    this.emit()
    if (outcomes.length === 1) return outcomes[0]
    // Résultats regroupés par variable (dans l'ordre de première apparition).
    const byName = new Map()
    outcomes.forEach((results, n) => {
      for (const r of results) {
        if (!byName.has(r.name)) byName.set(r.name, [])
        byName.get(r.name).push({ instance: last.entries[n].instance, value: r.value, error: r.error })
      }
    })
    return [...byName].map(([name, instances]) => {
      const main = instances.find((i) => i.instance === last.instance) ?? instances[0]
      return { name, value: main.value, error: main.error, instances }
    })
  }
}
