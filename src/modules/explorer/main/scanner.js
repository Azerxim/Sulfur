import dns from 'dns/promises'
import os from 'os'
import { ipToInt } from '@azerxim/sulfur-sdk'
import { DEFAULT_SCAN, MAX_PORTS_PER_SERVICE, SERVICES } from '../shared/constants'
import { t } from '../shared/i18n'
import { parseTargets } from './targets'
import {
  identifyBacnet,
  identifyEnip,
  identifyHttp,
  identifyIec104,
  identifyModbus,
  identifyMqtt,
  identifyNtp,
  identifyOpcua,
  identifyRdp,
  identifyS7,
  identifySnmp,
  isTcpOpen,
  readBanner
} from './probes'

/** Intervalle minimal entre deux états diffusés pendant une recherche (ms). */
const EMIT_INTERVAL = 250
/** Identifications et résolutions de noms menées en même temps. */
const IDENTIFY_CONCURRENCY = 16

const OPCUA_APPLICATION = 'Sulfur Network Explorer'

/**
 * Identification par service : `fn(host, port, options)` ; TCP : le port est déjà connu ouvert,
 * UDP : la réponse vaut détection.
 */
const IDENTIFY = {
  modbus: (host, port, o) => identifyModbus(host, port, { unitIds: o.modbusUnitIds, timeout: o.timeout }),
  s7: (host, port, o) => identifyS7(host, port, { slots: o.s7Slots, timeout: o.timeout }),
  opcua: (host, port, o) => o.opcua(host, port),
  enip: identifyEnip,
  bacnet: identifyBacnet,
  iec104: identifyIec104,
  dnp3: null,
  mqtt: (host, port, o) => identifyMqtt(host, port, { timeout: o.timeout, secure: o.secure }),
  http: (host, port, o) => identifyHttp(host, port, { timeout: o.timeout, secure: o.secure }),
  snmp: (host, port, o) => identifySnmp(host, port, { communities: o.snmpCommunities, timeout: o.timeout }),
  ntp: identifyNtp,
  ssh: readBanner,
  telnet: (host, port, o) => readBanner(host, port, { timeout: o.timeout, telnet: true }),
  ftp: readBanner,
  vnc: readBanner,
  rdp: identifyRdp
}

/** Liste de nombres entiers bornés, sans doublon (« 1, 255, 0 »). */
function numberList(text, { min, max, limit, label }) {
  const values = [
    ...new Set(
      String(text ?? '')
        .split(/[\s,;]+/)
        .filter(Boolean)
        .map((s) => {
          const n = Number(s)
          if (!Number.isInteger(n) || n < min || n > max) {
            throw new Error(t('explorer.errors.invalidList', { label, value: s, min, max }))
          }
          return n
        })
    )
  ]
  if (values.length > limit) throw new Error(t('explorer.errors.listTooLong', { label, max: limit }))
  return values
}

/**
 * Réglages de recherche vérifiés : cibles (réseaux privés seulement, voir `parseTargets`), services
 * activés et leurs ports, délais et identifications. Lève une erreur lisible sur toute saisie
 * invalide.
 */
export async function normalizeScan(input, { allow } = {}) {
  const config = { ...DEFAULT_SCAN, ...input }
  const addresses = await parseTargets(config.targets, allow ? { allow } : undefined)
  const services = []
  for (const service of SERVICES) {
    const saved = config.services?.[service.id] ?? DEFAULT_SCAN.services[service.id]
    if (!saved?.enabled) continue
    const ports = numberList(saved.ports, { min: 1, max: 65535, limit: MAX_PORTS_PER_SERVICE, label: service.label })
    if (ports.length) services.push({ ...service, ports })
  }
  if (!services.length) throw new Error(t('explorer.errors.noService'))
  const timeout = Math.round(Number(config.timeout))
  if (!Number.isFinite(timeout) || timeout < 100 || timeout > 10000)
    throw new Error(t('explorer.errors.invalidTimeout'))
  const concurrency = Math.round(Number(config.concurrency))
  if (!Number.isFinite(concurrency) || concurrency < 1 || concurrency > 512) {
    throw new Error(t('explorer.errors.invalidConcurrency'))
  }
  const communities = [
    ...new Set(
      String(config.snmpCommunities ?? '')
        .split(/[\s,;]+/)
        .filter(Boolean)
    )
  ]
  if (communities.some((c) => c.length > 64) || communities.length > 4) {
    throw new Error(t('explorer.errors.listTooLong', { label: 'SNMP', max: 4 }))
  }
  return {
    addresses,
    services,
    timeout,
    concurrency,
    modbusUnitIds: numberList(config.modbusUnitIds, { min: 0, max: 255, limit: 8, label: 'Modbus Unit ID' }),
    s7Slots: numberList(config.s7Slots, { min: 0, max: 31, limit: 8, label: 'S7' }),
    snmpCommunities: communities.length ? communities : ['public'],
    resolveNames: config.resolveNames !== false
  }
}

/** File d'attente bornée : au plus `limit` tâches en cours. */
export function createLimiter(limit) {
  let active = 0
  const waiting = []
  const next = () => {
    if (active >= limit || !waiting.length) return
    active++
    const { fn, resolve } = waiting.shift()
    Promise.resolve()
      .then(fn)
      .then(resolve, resolve)
      .finally(() => {
        active--
        next()
      })
  }
  return (fn) =>
    new Promise((resolve) => {
      waiting.push({ fn, resolve })
      next()
    })
}

/** Message d'une erreur de sonde (code système à défaut de message). */
const errorText = (err) => err?.message || err?.code || String(err)

/**
 * Recherche et identification des équipements d'un réseau privé.
 *
 * Déroulement : (1) recherche des ports TCP ouverts et des services UDP qui répondent, toutes
 * cibles confondues, avec au plus `concurrency` sondes simultanées ; (2) identification de chaque
 * service TCP trouvé, dès sa découverte ; (3) noms DNS des équipements trouvés. Un seul balayage à
 * la fois ; `stop()` n'attend que les sondes déjà lancées (chacune bornée par le délai d'attente).
 *
 * `opcuaPki` : magasin de certificats du client OPC UA (PkiStore du module OPC UA), créé à la
 * demande ; `onStatus(status)` : état diffusé à l'interface.
 */
export class Scanner {
  running = false
  stopping = false
  devices = new Map()
  progress = null
  error = null
  lastEmit = 0
  emitTimer = null

  constructor({ opcuaPki = null, onStatus = () => {}, allow } = {}) {
    this.opcuaPki = opcuaPki
    this.onStatus = onStatus
    this.allow = allow
  }

  status() {
    return {
      running: this.running,
      stopping: this.stopping,
      progress: this.progress,
      error: this.error,
      devices: [...this.devices.values()].sort((a, b) => ipToInt(a.address) - ipToInt(b.address))
    }
  }

  /** État diffusé au plus toutes les EMIT_INTERVAL ms (immédiatement si `now`). */
  changed(now = false) {
    clearTimeout(this.emitTimer)
    const wait = EMIT_INTERVAL - (Date.now() - this.lastEmit)
    if (now || wait <= 0) {
      this.lastEmit = Date.now()
      this.onStatus(this.status())
    } else {
      this.emitTimer = setTimeout(() => this.changed(true), wait)
    }
  }

  /** Démarre une recherche (réglages vérifiés avant tout) ; retourne l'état initial. */
  async start(input) {
    if (this.running) throw new Error(t('explorer.errors.alreadyRunning'))
    const config = await normalizeScan(input, { allow: this.allow })
    const tcpPorts = new Map()
    const udp = []
    for (const service of config.services) {
      for (const port of service.ports) {
        if (service.transport === 'udp') udp.push({ service, port })
        else tcpPorts.set(port, [...(tcpPorts.get(port) ?? []), service])
      }
    }
    this.running = true
    this.stopping = false
    this.error = null
    this.devices = new Map()
    this.progress = {
      phase: 'ports',
      done: 0,
      total: config.addresses.length * (tcpPorts.size + udp.length),
      hosts: config.addresses.length,
      identifying: 0,
      startedAt: Date.now(),
      finishedAt: null,
      stopped: false
    }
    this.changed(true)
    this.run(config, tcpPorts, udp)
      .catch((err) => {
        this.error = errorText(err)
      })
      .finally(() => this.finish())
    return this.status()
  }

  /** Arrêt demandé : plus aucune sonde lancée, celles en cours se terminent. */
  stop() {
    if (!this.running) return this.status()
    this.stopping = true
    this.changed(true)
    return this.status()
  }

  /** Efface les résultats (hors recherche en cours). */
  clear() {
    if (this.running) throw new Error(t('explorer.errors.alreadyRunning'))
    this.devices = new Map()
    this.progress = null
    this.error = null
    this.changed(true)
    return this.status()
  }

  async finish() {
    await this.disposeOpcua()
    this.running = false
    this.progress = { ...this.progress, phase: 'done', finishedAt: Date.now(), stopped: this.stopping }
    this.stopping = false
    this.changed(true)
  }

  device(address) {
    let device = this.devices.get(address)
    if (!device) {
      device = { address, name: null, services: [] }
      this.devices.set(address, device)
    }
    return device
  }

  async run(config, tcpPorts, udp) {
    const probe = createLimiter(config.concurrency)
    const identify = createLimiter(IDENTIFY_CONCURRENCY)
    const identifications = []
    const options = {
      timeout: config.timeout,
      modbusUnitIds: config.modbusUnitIds,
      s7Slots: config.s7Slots,
      snmpCommunities: config.snmpCommunities,
      opcua: (host, port) => this.identifyOpcua(host, port, config.timeout)
    }
    const tick = () => {
      this.progress.done++
      this.changed()
    }

    const probes = []
    for (const address of config.addresses) {
      for (const [port, services] of tcpPorts) {
        probes.push(
          probe(async () => {
            if (this.stopping) return
            const open = await isTcpOpen(address, port, config.timeout)
            tick()
            if (!open) return
            for (const service of services) {
              const entry = this.addService(address, service, port)
              identifications.push(identify(() => this.identify(entry, address, port, service, options)))
            }
          })
        )
      }
      for (const { service, port } of udp) {
        probes.push(
          probe(async () => {
            if (this.stopping) return
            try {
              const identity = await IDENTIFY[service.id](address, port, { ...options, secure: false })
              const entry = this.addService(address, service, port)
              entry.identity = identity
            } catch {
              // pas de réponse : service absent
            }
            tick()
          })
        )
      }
    }
    await Promise.all(probes)
    this.progress.phase = 'identify'
    this.changed(true)
    await Promise.all(identifications)

    if (config.resolveNames && !this.stopping && this.devices.size) {
      this.progress.phase = 'names'
      this.changed(true)
      await Promise.all(
        [...this.devices.values()].map((device) =>
          identify(async () => {
            if (this.stopping) return
            try {
              const [name] = await Promise.race([
                dns.reverse(device.address),
                new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000))
              ])
              device.name = name ?? null
              this.changed()
            } catch {
              // pas de nom
            }
          })
        )
      )
    }
  }

  addService(address, service, port) {
    const device = this.device(address)
    const entry = {
      id: service.id,
      port,
      transport: service.transport,
      tls: !!service.tls?.includes(port),
      identity: null,
      error: null,
      pending: service.transport === 'tcp' && !!IDENTIFY[service.id]
    }
    device.services.push(entry)
    device.services.sort((a, b) => a.port - b.port || a.id.localeCompare(b.id))
    this.changed()
    return entry
  }

  async identify(entry, address, port, service, options) {
    const fn = IDENTIFY[service.id]
    if (!fn) return
    if (this.stopping) {
      entry.pending = false
      return
    }
    this.progress.identifying++
    try {
      entry.identity = await fn(address, port, { ...options, secure: entry.tls })
    } catch (err) {
      entry.error = errorText(err)
    } finally {
      entry.pending = false
      this.progress.identifying--
      this.changed()
    }
  }

  /** Gestionnaire de certificats OPC UA partagé par les identifications d'une recherche. */
  async identifyOpcua(host, port, timeout) {
    if (!this.opcuaPki) throw new Error(t('explorer.errors.noOpcua'))
    this.opcuaManager ??= (async () => {
      const cm = await this.opcuaPki.createManager(true)
      const applicationUri = `urn:${os.hostname()}:${OPCUA_APPLICATION.replace(/\s+/g, '')}`
      // Certificat créé une fois pour toutes (la génération de la clé peut prendre plusieurs secondes).
      await this.opcuaPki.ensureOwnCertificate(cm, { commonName: OPCUA_APPLICATION, applicationUri })
      return { cm, applicationUri }
    })()
    const { cm, applicationUri } = await this.opcuaManager
    return identifyOpcua(host, port, {
      timeout,
      certificateManager: cm,
      applicationName: OPCUA_APPLICATION,
      applicationUri
    })
  }

  async disposeOpcua() {
    const pending = this.opcuaManager
    this.opcuaManager = null
    if (!pending) return
    try {
      const { cm } = await pending
      await cm.dispose()
    } catch {
      // gestionnaire non créé
    }
  }

  /** Arrêt du module : recherche interrompue. */
  async dispose() {
    this.stop()
    clearTimeout(this.emitTimer)
  }
}
