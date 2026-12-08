import { isPlainObject, t } from '@azerxim/sulfur-sdk'
import { createFlowServices } from './ai-control-flows'

/** Champs d'état qui signalent une instance en marche (comme l'activité affichée dans l'interface). */
const ACTIVE_FIELDS = ['running', 'connected', 'open', 'polling', 'repeating', 'receiving', 'recording']
const isActive = (status) => ACTIVE_FIELDS.some((field) => status?.[field])
const endpointOf = (status) => status?.endpointUrl ?? status?.url ?? status?.endpoint ?? status?.endpoints?.[0] ?? null

/** Délai avant l'installation d'une mise à jour : la réponse MCP part avant la fermeture de Sulfur. */
const INSTALL_DELAY = 1500

/**
 * Services de l'application offerts au serveur MCP de pilotage (voir McpControlServer) : instances des
 * modules, configuration, activation des modules, mises à jour et flux du simulateur. Tout passe par les canaux que
 * l'interface utilise (`host.call`), si bien que l'interface reste à jour (événements des modules).
 *  - `host` : ModuleHost ; `moduleIds()` : modules configurables et désactivables ;
 *  - `transfer` : retour de registerConfigTransfer ; `switcher` : retour de registerModuleSwitch ;
 *  - `updater()` : service des mises à jour (null s'il n'est pas chargé).
 */
export function createControlServices({ host, moduleIds, transfer, switcher, updater }) {
  const manifestOf = (id) => host.modules.find((m) => m.manifest.id === id)?.manifest

  /** Modules actifs qui ont des instances (canaux de defineInstances). */
  const instancedModules = () =>
    moduleIds().filter((id) => host.active.has(id) && host.hasChannel(`${id}:instances:list`))

  function instancedModule(id) {
    const module = String(id ?? '')
    if (!instancedModules().includes(module)) throw new Error(t('aiControl.errors.noInstances', { module }))
    return module
  }

  async function instanceOf(module, id) {
    const list = await host.call(`${module}:instances:list`)
    const instance = list.find((i) => i.id === id)
    if (!instance) throw new Error(t('errors.unknownInstance', { id: String(id) }))
    return instance
  }

  /** Rôles d'un module : [{ role, label, startable }] (modules construits avec un SDK plus ancien : déduits). */
  async function rolesOf(module) {
    if (host.hasChannel(`${module}:instances:roles`)) return host.call(`${module}:instances:roles`)
    const list = await host.call(`${module}:instances:list`)
    return [...new Set(list.map((i) => i.role))].map((role) => ({ role, label: role, startable: false }))
  }

  async function listInstances(module) {
    const ids = module ? [instancedModule(module)] : instancedModules()
    const result = []
    for (const id of ids) {
      const roles = await rolesOf(id)
      for (const { role, startable } of roles) {
        const statuses = host.hasChannel(`${id}:${role}:status`) ? await host.call(`${id}:${role}:status`) : []
        for (const status of Array.isArray(statuses) ? statuses : []) {
          result.push({
            module: id,
            id: status.instance,
            role,
            name: status.name,
            running: isActive(status),
            endpoint: endpointOf(status),
            startable
          })
        }
      }
    }
    return result
  }

  /** Réglages enregistrés d'une instance : sections `<section>:<id>`, par nom de section. */
  function instanceConfig(module, id) {
    const config = host.configs.get(module)?.get() ?? {}
    const suffix = `:${id}`
    return Object.fromEntries(
      Object.entries(config)
        .filter(([section]) => section.endsWith(suffix))
        .map(([section, value]) => [section.slice(0, -suffix.length), value])
    )
  }

  const instances = {
    list: listInstances,
    roles: (module) => rolesOf(instancedModule(module)),
    async create(module, role, name) {
      return host.call(`${instancedModule(module)}:instances:create`, role, name ?? null)
    },
    async rename(module, id, name) {
      await host.call(`${instancedModule(module)}:instances:rename`, id, name)
      return instanceOf(module, id)
    },
    async remove(module, id) {
      await host.call(`${instancedModule(module)}:instances:remove`, id)
      return { removed: id }
    },
    async start(module, id) {
      const mod = instancedModule(module)
      if (!host.hasChannel(`${mod}:instances:start`)) throw new Error(t('aiControl.errors.cannotStart', { module }))
      return host.call(`${mod}:instances:start`, id)
    },
    async stop(module, id) {
      const mod = instancedModule(module)
      if (!host.hasChannel(`${mod}:instances:stop`)) throw new Error(t('aiControl.errors.cannotStart', { module }))
      return host.call(`${mod}:instances:stop`, id)
    },
    async getConfig(module, id) {
      const mod = instancedModule(module)
      const instance = await instanceOf(mod, id)
      return { instance, sections: instanceConfig(mod, id) }
    },
    /**
     * Remplace (`merge` faux) ou complète (objets, par défaut) la section `<section>:<id>` (section : rôle
     * de l'instance par défaut). Une instance en marche garde ses réglages jusqu'à son redémarrage.
     */
    async setConfig(module, id, section, value, merge = true) {
      const mod = instancedModule(module)
      const instance = await instanceOf(mod, id)
      const name = String(section || instance.role)
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(name)) throw new Error(t('aiControl.errors.invalidSection', { section: name }))
      const key = `${name}:${id}`
      const previous = host.configs.get(mod).get()[key]
      const next = merge && isPlainObject(previous) && isPlainObject(value) ? { ...previous, ...value } : value
      transfer.setSection(mod, key, next)
      return { instance, section: name, value: next }
    }
  }

  const config = {
    export: () => transfer.exportBundle(),
    import: (bundle) => {
      const { modules, kept, ignored } = transfer.importBundle(
        typeof bundle === 'string' ? bundle : JSON.stringify(bundle)
      )
      return { modules: Object.keys(modules), kept, ignored }
    }
  }

  const modules = {
    list() {
      const switchable = moduleIds()
      return host.modules.map((mod) => {
        const id = mod.manifest.id
        return {
          id,
          name: mod.manifest.name,
          enabled: !host.disabled.has(id),
          active: host.active.has(id),
          switchable: switchable.includes(id),
          busy: host.active.has(id) && !!mod.busy?.()
        }
      })
    },
    async setEnabled(id, enabled) {
      const module = String(id ?? '')
      if (!manifestOf(module) || !moduleIds().includes(module)) {
        throw new Error(t('aiControl.errors.notSwitchable', { module }))
      }
      const current = [...host.disabled]
      const next = enabled ? current.filter((x) => x !== module) : [...new Set([...current, module])]
      const disabled = await switcher.setDisabled(next)
      return { module, enabled: !disabled.includes(module) }
    }
  }

  const service = () => {
    const u = updater()
    if (!u) throw new Error(t('aiControl.errors.noUpdater'))
    return u
  }
  /** État utile à l'IA (sans les champs internes). */
  const summary = (s) => ({
    supported: s.supported,
    canInstall: s.canInstall,
    currentVersion: s.currentVersion,
    status: s.status,
    version: s.version,
    progress: s.progress,
    error: s.error,
    releaseUrl: s.releaseUrl
  })
  const updates = {
    state: () => summary(service().state()),
    check: async () => summary(await service().check()),
    download: async () => {
      const u = service()
      if (!u.state().canInstall) throw new Error(t('aiControl.errors.cannotInstall'))
      // Téléchargement long : lancé sans l'attendre, son avancement se lit avec l'état.
      u.download().catch(() => {})
      return summary(u.state())
    },
    install: () => {
      const u = service()
      if (u.state().status !== 'downloaded') throw new Error(t('aiControl.errors.notDownloaded'))
      setTimeout(() => u.install(), INSTALL_DELAY)
      return { ...summary(u.state()), restarting: true }
    }
  }

  return { instances, config, modules, updates, flows: createFlowServices({ host, transfer }) }
}
