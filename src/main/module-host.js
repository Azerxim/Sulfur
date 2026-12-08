import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { checkManifest, instancesOf, moduleT, t } from '@azerxim/sulfur-sdk'
import { APP_VERSION } from '@shared/app'
import { ConfigStore } from './config-store'
import { ModuleLogs, describe } from './module-logs'

/** Canal IPC dont le résultat est enveloppé ({ ok, data } ou { ok: false, error }). Remplace un canal existant. */
function handleChannel(channel, fn) {
  ipcMain.removeHandler(channel)
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, data: await fn(...args) }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}

/** Actions de simple lecture, appelées sans cesse par l'interface : absentes du journal de débogage. */
const QUIET_ACTIONS = /(^|:)(status|list|roles|values|history|log|logs|config:load)$/

/** Nom traduit d'un module (messages d'erreur). */
const moduleName = (mod) => moduleT(mod.manifest.id)(`${mod.manifest.id}.name`, null, mod.manifest.name)

/**
 * Charge les modules côté process principal et leur fournit un contexte :
 *  - ctx.handle(action, fn) : enregistre un handler `<moduleId>:<action>` appelable depuis le renderer
 *  - ctx.emit(event, payload) : diffuse un événement `<moduleId>:<event>` à toutes les fenêtres
 *  - ctx.dataDir : dossier de données persistant propre au module
 *  - ctx.config() : configuration enregistrée du module (voir ci-dessous)
 *  - ctx.setConfig(section, value) : remplace une section de cette configuration (état propre au
 *    process principal, comme les flux déployés du simulateur)
 *  - ctx.expose(api) : publie les points de données du module pour les autres modules
 *    (contrat décrit dans `points.js` du SDK)
 *  - ctx.peers() : points publiés par les autres modules actifs, [{ id, api }] ; `api.setFaults`
 *    n'y remplace que les défauts injectés par l'appelant (voir peerApi)
 *  - ctx.log(...args) : message écrit dans la console et, au niveau Infos, dans le journal du module
 *  - ctx.logger.{error, warn, info, debug}(message, source?) : entrée du journal du module (voir
 *    module-logs.js), écrite selon le niveau réglé pour le module ; `ctx.logger.level()` donne ce
 *    niveau ('off', 'info', 'debug')
 *
 * Journal des modules : les événements `log` des modules (et de leurs instances) y sont écrits, ainsi
 * que, en débogage, chaque action appelée et chaque événement diffusé (voir ModuleLogs).
 *
 * Chaque module dispose aussi d'une configuration enregistrée (`<dataDir>/config.json`), lue et écrite
 * par l'interface via les canaux `<moduleId>:config:load`, `<moduleId>:config:save` et
 * `<moduleId>:config:reset`. Un module peut exporter `busy()` (serveur démarré, client connecté) :
 * l'import d'une configuration est alors refusé. Il peut aussi exporter `migrateConfig(config)`, qui
 * convertit une configuration d'une version antérieure, au chargement comme à l'import.
 *
 * Un module désactivé (Paramètres → Modules) n'est pas activé : ni ses canaux ni ses points
 * n'existent, mais sa configuration enregistrée reste disponible (interface, import / export).
 *
 * Le manifeste de chaque module est vérifié avant tout (voir `checkManifest`) : un module invalide
 * ou incompatible (API des modules, version de Sulfur) est refusé et n'existe pas pour
 * l'application ; il est listé dans `rejected` avec la raison du refus. Un module dont l'activation
 * échoue au démarrage est retiré de la même façon (raison `activateFailed`).
 */
export class ModuleHost {
  /** Modules enregistrés, actifs ou non, dans l'ordre de chargement. */
  modules = []
  /** Identifiants des modules activés. */
  active = new Set()
  /** Identifiants des modules désactivés par l'utilisateur. */
  disabled = new Set()
  /** Modules refusés au chargement : [{ id, name, version, reason, params }] (libellés : modules.problems.*). */
  rejected = []
  contexts = new Map()
  /** Configurations enregistrées, par identifiant de module. */
  configs = new Map()
  /** Points publiés par les modules (ctx.expose), par identifiant de module. */
  apis = new Map()
  /**
   * Défauts injectés dans chaque module, par source : module visé -> (module appelant -> défauts).
   * Plusieurs modules (simulateur, pilotage MCP) peuvent ainsi injecter des défauts dans un même
   * module sans effacer ceux des autres : le module reçoit la réunion de toutes les sources.
   */
  faultSources = new Map()
  /** Fonctions des canaux enregistrés par ctx.handle, par canal : appelables depuis le process principal (call). */
  handlers = new Map()
  /** Journaux des modules (fichiers), créé au premier usage (voir moduleLogs). */
  logs = null

  /** Journaux des modules : `<userData>/logs/<moduleId>.log`. */
  moduleLogs() {
    this.logs ??= new ModuleLogs(join(app.getPath('userData'), 'logs'))
    return this.logs
  }

  /**
   * Source d'une entrée du journal d'après le nom de l'événement : nom de l'instance pour
   * `<role>:<instance>:<événement>` (identifiant si elle n'est plus listée), vide sinon.
   */
  logSource(id, event) {
    const parts = event.split(':')
    if (parts.length < 3) return ''
    const instance = parts[parts.length - 2]
    const listed = instancesOf(this.configs.get(id)?.get() ?? {}).find((i) => i.id === instance)
    return listed?.name ?? instance
  }

  /**
   * Vue des points de `target` donnée au module `caller` : `setFaults` n'y remplace que les défauts
   * de `caller`. Les autres membres sont ceux de l'API publiée (prototype : `this` conservé).
   */
  peerApi(target, api, caller) {
    if (typeof api.setFaults !== 'function') return api
    const sources = this.faultSources
    return Object.assign(Object.create(api), {
      setFaults(faults) {
        const byCaller = sources.get(target) ?? new Map()
        sources.set(target, byCaller)
        if (faults?.length) byCaller.set(caller, faults)
        else byCaller.delete(caller)
        return api.setFaults([...byCaller.values()].flat())
      }
    })
  }

  /**
   * `disabled` : modules à ne pas activer (leur configuration est chargée quand même) ;
   * `external` : modules externes (leurs refus sont marqués `external`, voir unload).
   */
  async load(modules, { disabled = [], external = false } = {}) {
    for (const id of disabled) this.disabled.add(id)
    for (const mod of modules) {
      const problem = checkManifest(mod.manifest, {
        appVersion: APP_VERSION,
        loadedIds: this.modules.map((m) => m.manifest.id)
      })
      if (problem) {
        this.reject(mod, problem, external)
        continue
      }
      const id = mod.manifest.id
      const ctx = this.createContext(id)
      const config = new ConfigStore(join(ctx.dataDir, 'config.json'))
      const migrated = this.migrate(id, config.get(), [mod])
      if (migrated !== config.get()) config.replace(migrated)
      this.configs.set(id, config)
      ctx.config = () => config.get()
      ctx.setConfig = (section, value) => config.set(section, value)
      handleChannel(`${id}:config:load`, () => config.get())
      handleChannel(`${id}:config:save`, (section, value) => config.set(section, value))
      handleChannel(`${id}:config:reset`, () => config.replace({}))
      this.contexts.set(id, ctx)
      this.modules.push(mod)
      if (this.disabled.has(id)) {
        console.log(`[sulfur] module "${id}" désactivé`)
        continue
      }
      try {
        await this.activate(mod)
      } catch (err) {
        // Module en échec au démarrage (module externe notamment) : retiré, comme un module refusé.
        console.error(`[sulfur] erreur au chargement du module "${id}"`, err)
        this.forget(id)
        this.reject(mod, { reason: 'activateFailed', params: { message: err?.message ?? String(err) } }, external)
      }
    }
  }

  reject(mod, { reason, params }, external = false) {
    const { id = '?', name, version = '?' } = mod?.manifest ?? {}
    this.rejected.push({
      id: String(id),
      name: String(name ?? id),
      version: String(version),
      reason,
      params,
      ...(external ? { external: true } : {})
    })
    console.warn(`[sulfur] module "${id}" refusé : ${t(`modules.problems.${reason}`, params)}`)
  }

  async activate(mod) {
    const id = mod.manifest.id
    try {
      await mod.activate(this.contexts.get(id))
    } catch (err) {
      this.release(id)
      throw err
    }
    this.active.add(id)
    console.log(`[sulfur] module "${id}" chargé`)
    this.moduleLogs().write(id, 'info', '', t('logs.activated', { version: mod.manifest.version ?? '?' }))
  }

  /** Arrêt d'un module : serveurs et clients arrêtés, canaux et points retirés. */
  async deactivate(mod) {
    const id = mod.manifest.id
    try {
      await mod.deactivate?.()
    } catch (err) {
      console.error(`[sulfur] erreur à l'arrêt du module "${id}"`, err)
      this.moduleLogs().write(id, 'error', '', describe(err))
    }
    this.moduleLogs().write(id, 'info', '', t('logs.deactivated'))
    this.release(id)
    this.active.delete(id)
  }

  /**
   * Canaux d'état des modules actifs (`<moduleId>:status`, `<moduleId>:server:status`…), par
   * identifiant : l'interface en déduit l'activité de chaque module (barre latérale, accueil).
   */
  statusChannels() {
    return Object.fromEntries(
      this.activeModules().map((m) => [
        m.manifest.id,
        [...this.contexts.get(m.manifest.id).channels].filter((channel) => /:status$/.test(channel))
      ])
    )
  }

  /**
   * Appelle depuis le process principal le canal `channel` d'un module actif (`<moduleId>:<action>`),
   * comme le ferait l'interface (pilotage par une IA). Erreur si le canal n'existe pas.
   */
  async call(channel, ...args) {
    const fn = this.handlers.get(channel)
    if (!fn) throw new Error(t('errors.unknownChannel', { channel }))
    return fn(...args)
  }

  /** Le canal existe (module actif qui l'a enregistré). */
  hasChannel(channel) {
    return this.handlers.has(channel)
  }

  /** Événement diffusé à toutes les fenêtres. */
  broadcast(channel, payload) {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send(channel, payload)
    }
  }

  /** Canaux et points d'un module retirés. */
  release(id) {
    const ctx = this.contexts.get(id)
    for (const channel of ctx.channels) {
      ipcMain.removeHandler(channel)
      this.handlers.delete(channel)
    }
    ctx.channels.clear()
    this.apis.delete(id)
    // Défauts reçus par ce module oubliés (il repart sans défaut à sa réactivation) ; ceux qu'il
    // injectait ailleurs ont été retirés par son arrêt (simulateur, pilotage).
    this.faultSources.delete(id)
  }

  /**
   * Modules désactivés (parmi `switchable`) : les nouveaux désactivés sont arrêtés, les réactivés
   * sont activés aussitôt. Refusé si un module à désactiver a un serveur ou un client en marche.
   * Retourne la liste retenue.
   */
  async setDisabled(ids, switchable) {
    const wanted = new Set((Array.isArray(ids) ? ids : []).filter((id) => switchable.includes(id)))
    const stopping = this.modules.filter((m) => wanted.has(m.manifest.id) && this.active.has(m.manifest.id))
    const busy = stopping.filter((m) => m.busy?.())
    if (busy.length) throw new Error(t('errors.modulesBusy', { modules: busy.map(moduleName).join(', ') }))
    // Les modules transverses (simulateur, courbes) sont chargés après ceux dont ils lisent les
    // points : ils sont arrêtés avant eux.
    for (const mod of [...stopping].reverse()) await this.deactivate(mod)
    this.disabled = wanted
    for (const mod of this.modules) {
      if (!wanted.has(mod.manifest.id) && !this.active.has(mod.manifest.id)) await this.activate(mod)
    }
    return [...wanted]
  }

  /** Module (inactif) retiré : configuration et canaux de configuration compris. */
  forget(id) {
    for (const action of ['load', 'save', 'reset']) ipcMain.removeHandler(`${id}:config:${action}`)
    this.configs.delete(id)
    this.contexts.delete(id)
    this.disabled.delete(id)
    this.modules = this.modules.filter((m) => m.manifest.id !== id)
  }

  /**
   * Modules `ids` arrêtés puis retirés (actualisation des modules externes), ainsi que les refus
   * de modules externes. Leur configuration enregistrée reste sur le disque.
   */
  async unload(ids) {
    const leaving = this.modules.filter((m) => ids.includes(m.manifest.id))
    for (const mod of [...leaving].reverse()) {
      if (this.active.has(mod.manifest.id)) await this.deactivate(mod)
    }
    for (const mod of leaving) this.forget(mod.manifest.id)
    this.rejected = this.rejected.filter((r) => !r.external)
  }

  /** Configuration d'un module convertie par son `migrateConfig` (inchangée s'il n'en a pas). */
  migrate(id, config, modules = this.modules) {
    const mod = modules.find((m) => m.manifest.id === id)
    return mod?.migrateConfig ? mod.migrateConfig(config) : config
  }

  /** Modules actifs, dans l'ordre de chargement. */
  activeModules() {
    return this.modules.filter((m) => this.active.has(m.manifest.id))
  }

  async dispose() {
    for (const mod of this.activeModules().reverse()) await this.deactivate(mod)
    this.modules = []
  }

  createContext(id) {
    const apis = this.apis
    const host = this
    const channels = new Set()
    return {
      dataDir: join(app.getPath('userData'), 'modules', id),
      config: () => ({}),
      channels,
      expose(api) {
        apis.set(id, api)
      },
      peers() {
        return [...apis]
          .filter(([peer]) => peer !== id)
          .map(([peer, api]) => ({ id: peer, api: host.peerApi(peer, api, id) }))
      },
      handle(action, fn) {
        const channel = `${id}:${action}`
        const logged = host.loggedHandler(id, action, fn)
        handleChannel(channel, logged)
        channels.add(channel)
        host.handlers.set(channel, logged)
      },
      emit(event, payload) {
        host.broadcast(`${id}:${event}`, payload)
        const logs = host.moduleLogs()
        if (logs.enabled(id)) logs.event(id, event, payload, (name) => host.logSource(id, name))
      },
      log(...args) {
        console.log(`[${id}]`, ...args)
        host.moduleLogs().write(id, 'info', '', args.map(describe).join(' '))
      },
      logger: Object.fromEntries([
        ...['error', 'warn', 'info', 'debug'].map((level) => [
          level,
          (message, source = '') => host.moduleLogs().write(id, level, source, describe(message))
        ]),
        ['level', () => host.moduleLogs().level(id)]
      ])
    }
  }

  /**
   * Action d'un module journalisée : en débogage, chaque appel, ses arguments et son résultat (sauf
   * les lectures répétées : états, listes) ; dès le niveau Infos, les actions refusées (erreur).
   */
  loggedHandler(id, action, fn) {
    const quiet = QUIET_ACTIONS.test(action)
    return async (...args) => {
      const logs = this.moduleLogs()
      if (!quiet && logs.debugging(id)) {
        logs.write(id, 'debug', this.instanceArg(id, action, args[0]), `${action} ${describe(args)}`)
      }
      try {
        const result = await fn(...args)
        if (!quiet && logs.debugging(id)) {
          logs.write(id, 'debug', this.instanceArg(id, action, args[0]), `${action} → ${describe(result)}`)
        }
        return result
      } catch (err) {
        logs.write(id, 'warn', this.instanceArg(id, action, args[0]), `${action} : ${describe(err)}`)
        throw err
      }
    }
  }

  /** Nom de l'instance visée par une action `<role>:<action>` (premier argument), vide sinon. */
  instanceArg(id, action, first) {
    if (typeof first !== 'string' || !action.includes(':')) return ''
    return instancesOf(this.configs.get(id)?.get() ?? {}).find((i) => i.id === first)?.name ?? ''
  }
}
