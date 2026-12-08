import fs from 'fs'
import path from 'path'

/**
 * Journal de chaque module dans un fichier (`<dossier>/<moduleId>.log`), selon un niveau réglé par
 * module dans les Paramètres → Modules :
 *  - `off` : rien n'est écrit (par défaut) ;
 *  - `info` : journal du module (événements `log` de ses instances : connexions, requêtes, erreurs…),
 *    messages `ctx.log`, démarrage et arrêt du module, actions refusées ;
 *  - `debug` : en plus, chaque action appelée (interface, pilotage IA) avec ses arguments et chaque
 *    événement diffusé (sauf les états et valeurs, trop fréquents), et les entrées de niveau `debug`.
 *
 * Une ligne par entrée, séparée par des tabulations : `date  NIVEAU  source  message` (source :
 * instance concernée, ou `-`). Un fichier qui dépasse MAX_SIZE est renommé `<moduleId>.1.log` (le
 * précédent devient `.2.log`, KEEP fichiers conservés). Mots de passe, clés et jetons sont masqués.
 */
export const LOG_LEVELS = ['off', 'info', 'debug']

/** Rang d'un niveau d'entrée : écrite si le réglage du module est au moins à ce rang. */
const ENTRY_RANK = { error: 1, warn: 1, info: 1, debug: 2 }
const SETTING_RANK = { off: 0, info: 1, debug: 2 }

export const MAX_SIZE = 5 * 1024 * 1024
/** Anciens fichiers conservés après rotation. */
export const KEEP = 2
/** Longueur maximale d'un message (arguments volumineux : fichiers importés, NodeSet…). */
export const MAX_MESSAGE = 2000

/** Événements trop fréquents ou sans intérêt pour le journal, même en débogage. */
const QUIET_EVENTS = new Set(['status', 'values', 'data', 'samples', 'progress', 'instances', 'nodeStatus'])

/** Clés dont la valeur n'est jamais écrite. */
const SECRET = /pass(word|phrase)?|secret|token|private|apikey|api_key|credential|^key$|pin$/i

/** Copie de `value` sans secrets, tableaux et chaînes raccourcis (pour l'écrire). */
export function redact(value, depth = 0) {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return value.length > 200 ? `${value.slice(0, 200)}…(${value.length})` : value
  if (typeof value !== 'object') return value
  if (depth > 5) return '…'
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return `<${value.byteLength} octets>`
  if (Array.isArray(value)) {
    const items = value.slice(0, 20).map((item) => redact(item, depth + 1))
    return value.length > 20 ? [...items, `…(${value.length})`] : items
  }
  if (value instanceof Error) return value.message
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [key, SECRET.test(key) && v ? '***' : redact(v, depth + 1)])
  )
}

/** Texte d'une valeur quelconque, sur une ligne. */
export function describe(value) {
  if (typeof value === 'string') return value
  if (value instanceof Error) return value.message
  try {
    return JSON.stringify(redact(value)) ?? String(value)
  } catch {
    return String(value)
  }
}

const oneLine = (text) => {
  const s = String(text).replace(/\r?\n/g, ' ⏎ ').replace(/\t/g, ' ')
  return s.length > MAX_MESSAGE ? `${s.slice(0, MAX_MESSAGE)}…` : s
}

/**
 * Message d'une entrée de journal d'un module : son `message` (ou `text`), suivi des autres champs
 * utiles (type, adresse…) ; sans message, tous les champs. `id`, `time` et `level` sont omis.
 */
export function entryMessage(entry) {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return describe(entry)
  const { id: _id, time: _time, level: _level, message, text, ...rest } = entry
  const fields = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null && v !== undefined && v !== ''))
  const main = message ?? text
  if (main === undefined || main === null) return describe(fields)
  return Object.keys(fields).length ? `${describe(main)} ${describe(fields)}` : describe(main)
}

export class ModuleLogs {
  /** Réglage par module : id -> 'info' | 'debug' (absent : off). */
  levels = new Map()
  /** Taille connue de chaque fichier (lue à la première écriture). */
  sizes = new Map()
  writing = Promise.resolve()

  constructor(dir, levels = {}) {
    this.dir = dir
    this.setLevels(levels)
  }

  /** Remplace tous les réglages (`{ moduleId: niveau }`), niveaux inconnus ignorés. */
  setLevels(levels) {
    this.levels.clear()
    for (const [id, level] of Object.entries(levels ?? {})) this.setLevel(id, level)
  }

  setLevel(id, level) {
    if (!LOG_LEVELS.includes(level) || level === 'off') this.levels.delete(id)
    else this.levels.set(id, level)
  }

  level(id) {
    return this.levels.get(id) ?? 'off'
  }

  /** Réglages actifs : { moduleId: niveau }. */
  toJSON() {
    return Object.fromEntries(this.levels)
  }

  /** Une entrée de niveau `level` du module `id` serait écrite. */
  enabled(id, level = 'info') {
    return SETTING_RANK[this.level(id)] >= (ENTRY_RANK[level] ?? 1)
  }

  /** Le module journalise les actions et événements (débogage). */
  debugging(id) {
    return this.level(id) === 'debug'
  }

  file(id) {
    return path.join(this.dir, `${id}.log`)
  }

  /** Écrit une entrée (`level` : error, warn, info, debug) si le réglage du module le permet. */
  write(id, level, source, message) {
    if (!this.enabled(id, level)) return
    const lvl = ENTRY_RANK[level] ? level : 'info'
    const line = `${new Date().toISOString()}\t${lvl.toUpperCase()}\t${oneLine(source || '-')}\t${oneLine(message)}\n`
    this.writing = this.writing.then(() => this.append(id, line)).catch(() => {})
  }

  async append(id, line) {
    const file = this.file(id)
    if (!this.sizes.has(id)) {
      await fs.promises.mkdir(this.dir, { recursive: true })
      this.sizes.set(
        id,
        await fs.promises.stat(file).then(
          (s) => s.size,
          () => 0
        )
      )
    }
    if (this.sizes.get(id) + line.length > MAX_SIZE) await this.rotate(id)
    await fs.promises.appendFile(file, line)
    this.sizes.set(id, this.sizes.get(id) + Buffer.byteLength(line))
  }

  /** `<id>.log` devient `<id>.1.log`, `<id>.1.log` devient `<id>.2.log`… (KEEP fichiers gardés). */
  async rotate(id) {
    const name = (n) => path.join(this.dir, n ? `${id}.${n}.log` : `${id}.log`)
    await fs.promises.rm(name(KEEP), { force: true })
    for (let n = KEEP - 1; n >= 0; n--) await fs.promises.rename(name(n), name(n + 1)).catch(() => {})
    this.sizes.set(id, 0)
  }

  /** Fichiers d'un module (actuel puis anciens), effacés. */
  async clear(id) {
    await this.writing
    for (let n = 0; n <= KEEP; n++) {
      await fs.promises.rm(path.join(this.dir, n ? `${id}.${n}.log` : `${id}.log`), { force: true })
    }
    this.sizes.delete(id)
  }

  /** Attend la fin des écritures en cours (avant de quitter, tests). */
  flush() {
    return this.writing
  }

  /**
   * Événement `event` diffusé par le module `id` : les journaux (`log`, `<role>:<instance>:log`)
   * sont écrits au niveau de chaque entrée ; en débogage, les autres événements aussi (sauf
   * QUIET_EVENTS). `sourceOf(event)` donne la source (instance) d'après le nom de l'événement.
   */
  event(id, event, payload, sourceOf = () => '') {
    const name = event.split(':').pop()
    if (name === 'log') {
      for (const entry of [].concat(payload ?? [])) {
        const level = typeof entry?.level === 'string' ? entry.level : 'info'
        this.write(id, level, sourceOf(event), entryMessage(entry))
      }
      return
    }
    if (!this.debugging(id) || QUIET_EVENTS.has(name)) return
    const entries = Array.isArray(payload) ? payload : [payload]
    for (const entry of entries) this.write(id, 'debug', sourceOf(event), `${name} ${entryMessage(entry)}`)
  }
}
