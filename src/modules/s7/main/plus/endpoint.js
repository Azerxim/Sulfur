/**
 * S7CommPlus servi par l'automate S7 simulé : une seule CPU, deux protocoles, comme une S7-1500.
 *
 * L'automate S7 accepte toutes les connexions ; une demande COTP dont le TSAP distant est un texte
 * (« SIMATIC-ROOT-HMI », « SIMATIC-ROOT-ES ») est confiée ici. Le programme symbolique est construit
 * depuis la configuration S7 : chaque bloc de données devient un bloc nommé, chaque point une
 * variable (`"Process".Temperature`, `Start_Button`), dont la valeur est celle du point S7 : mêmes
 * octets en S7comm (DB1.DBD0) et en S7CommPlus. État RUN / STOP, protection en écriture, identité,
 * défauts et journal sont ceux de l'automate S7.
 */
import { buildProgram } from './program.js'
import { S7PlusServer } from './server.js'
import { ITEM_ERRORS, PROTECTION_LEVELS } from '../../shared/plus/constants.js'
import { validateVariable } from '../../shared/plus/variables.js'
import { parseAddress } from '../../shared/address'
import { t } from '../../shared/i18n'

/** Version du firmware au format S7CommPlus (« V3.1 ») depuis la version de l'identité S7 (« V3.1.0 »). */
const firmwareOf = (version) => {
  const m = /^V?(\d+)\.(\d+)/i.exec(String(version ?? ''))
  return m ? `V${m[1]}.${m[2]}` : 'V3.1'
}

/** Numéro de bloc maximal accepté par S7CommPlus. */
const MAX_PLUS_DB = 59999

/** TSAP distant d'une demande S7CommPlus : texte « SIMATIC-… » (S7comm : 2 octets). */
export const isPlusTsap = (remote) => !!remote && remote.length > 2 && /^SIMATIC-/i.test(remote.toString('latin1'))

/** Réglages S7CommPlus d'un automate S7 : activation, niveau de protection et mot de passe. */
export function plusSettings(config) {
  const plus = config?.plus ?? {}
  const level = PROTECTION_LEVELS[plus.protection?.level] ? plus.protection.level : 'full'
  return {
    enabled: plus.enabled !== false,
    protection: { level, password: String(plus.protection?.password ?? '') }
  }
}

/**
 * Programme symbolique d'un automate S7 : blocs de données nommés (`DB<n>` sans nom), variables
 * tirées des points. Un point qui ne peut pas devenir une variable (nom qui n'est pas un symbole,
 * doublon, structure dans une zone I / Q / M, bloc au-delà de DB59999) est ignoré : `onSkip(point,
 * message)`. Retourne { program, accepted: ids des points servis }.
 */
export function symbolicProgram(config, onSkip = () => {}) {
  const names = new Set()
  const blocks = []
  for (const db of config.dbs ?? []) {
    const number = Number(db.number)
    if (!Number.isInteger(number) || number > MAX_PLUS_DB) continue
    let name = String(db.name ?? '').trim() || `DB${number}`
    if (!/^[A-Za-z_][\w]*$/.test(name) || names.has(name.toLowerCase())) name = `DB${number}`
    names.add(name.toLowerCase())
    blocks.push({ number, name })
  }
  const accepted = []
  for (const point of config.points ?? []) {
    let def
    try {
      const address = parseAddress(point.address)
      def = {
        id: point.id,
        block: address.area === 'DB' ? `DB${address.db}` : address.area,
        name: String(point.name ?? '').trim(),
        dataType: point.dataType,
        count: Number(point.count) || 0,
        length: point.length,
        readOnly: !!point.readOnly
      }
      validateVariable(def, blocks)
      // Doublons et conflits de structure : construction d'essai.
      buildProgram({ blocks, variables: [...accepted, def] })
      accepted.push(def)
    } catch (err) {
      onSkip(point, err.message)
    }
  }
  return { program: buildProgram({ blocks, variables: accepted }), accepted: accepted.map((d) => d.id) }
}

/**
 * Traitement S7CommPlus rattaché à un automate S7 (`host`, voir S7Server) : connexions confiées par
 * `accept(socket, frames)`, programme et réglages mis à jour par `configure()`.
 */
export class PlusEndpoint {
  constructor(host, getCertificate) {
    this.host = host
    this.getCertificate = getCertificate
    const plus = new S7PlusServer({
      certificate: getCertificate,
      onStatus: () => host.onStatus(host.status()),
      onLog: (entry) => host.log(entry.level, `S7CommPlus · ${entry.message}`)
    })
    // État de la CPU, défauts et protection en écriture : ceux de l'automate S7.
    Object.defineProperty(plus, 'cpuState', { get: () => host.cpuState, set: () => {} })
    plus.setCpuState = (state, by) => host.setCpuState(state, by)
    plus.fault = (type, id) => host.fault(type, id)
    // Code forcé d'un défaut « exception » : codes S7comm, traduits en défaut matériel S7CommPlus.
    plus.forcedCode = (write) => (host.forcedCode(write) ? ITEM_ERRORS.HARDWARE_FAULT : null)
    plus.startSimulation = () => {}
    this.plus = plus
  }

  get sessions() {
    return this.plus.sessions
  }

  /** Démarrage de l'automate : certificat TLS et programme. */
  async start() {
    this.plus.certificate = await this.getCertificate()
    this.plus.server = this.host.server
    this.configure()
  }

  /**
   * Programme et réglages (après le démarrage, l'ajout ou la suppression d'un point, un changement
   * de protection) : chaque variable lit et écrit la valeur de son point S7.
   */
  configure() {
    const { host } = this
    const settings = plusSettings(host.config)
    const skipped = []
    const { program } = symbolicProgram(host.config, (point, message) => skipped.push({ point, message }))
    for (const node of program.variables.values()) {
      const id = node.def.id
      Object.defineProperty(node, 'value', {
        configurable: true,
        get: () => host.points.get(id)?.value,
        set: (value) => {
          host.setPointValue(id, value)
        }
      })
    }
    this.plus.program = program
    this.plus.config = {
      ...host.config,
      protection: settings.protection,
      identity: { ...host.config.identity, firmware: firmwareOf(host.config.identity?.version) }
    }
    const signature = skipped.map((s) => `${s.point.id}:${s.message}`).join('|')
    if (skipped.length && signature !== this.lastSkipped) {
      for (const { point, message } of skipped) {
        host.log('warn', t('s7.plus.log.pointSkipped', { name: point.name || point.address, message }))
      }
    }
    this.lastSkipped = signature
  }

  /** Connexion S7CommPlus : la demande COTP déjà lue est remise en tête du flux. */
  accept(socket, pending) {
    socket.pause()
    socket.unshift(pending)
    this.plus.onConnection(socket)
    // Flux mis en pause explicitement : l'écouteur du canal S7CommPlus ne le relance pas seul.
    socket.resume()
  }

  /** Connexions ouvertes (état de l'automate). */
  connections() {
    return this.plus.status().connections.map((c) => ({ ...c, protocol: 'S7CommPlus' }))
  }

  certificateInfo() {
    return this.plus.certificate?.info ?? null
  }

  closeAll() {
    for (const s of this.plus.sessions.values()) s.channel.destroy()
    this.plus.sessions.clear()
  }

  stop() {
    this.closeAll()
    this.plus.server = null
  }
}
