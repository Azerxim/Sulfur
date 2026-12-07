import { DEFAULT_REMOTE_PORT } from './constants'

/**
 * Connexions simultanées à plusieurs Runtime Managers : celui de ce PC (`local`) et ceux de PC
 * distants. Une connexion est identifiée par son PC et son port ; une instance, par sa référence :
 * son nom pour ce PC, « PC/nom » (ou « PC:port/nom ») pour un PC distant.
 */

const cleanHost = (host) =>
  String(host ?? '')
    .trim()
    .toLowerCase()

/** Identifiant d'une connexion : `local`, ou `remote:<pc>:<port>`. */
export function connectionId({ mode = 'local', host, port } = {}) {
  if (mode !== 'remote') return 'local'
  return `remote:${cleanHost(host)}:${Number(port) || DEFAULT_REMOTE_PORT}`
}

/** Libellé d'une connexion distante (préfixe des références de ses instances), vide pour ce PC. */
export function connectionLabel({ mode = 'local', host, port } = {}) {
  if (mode !== 'remote') return ''
  const p = Number(port) || DEFAULT_REMOTE_PORT
  const h = String(host ?? '').trim()
  return p === DEFAULT_REMOTE_PORT ? h : `${h}:${p}`
}

/** Référence d'une instance : son nom sur ce PC, « libellé/nom » sur un PC distant. */
export function instanceRef(connection, name) {
  const label = connectionLabel(connection)
  return label ? `${label}/${name}` : name
}

/** Cible enregistrée : { key, mode, host, port, autoConnect }. */
function target(item, index) {
  const mode = item?.mode === 'remote' ? 'remote' : 'local'
  return {
    key: mode === 'local' ? 'local' : String(item?.key || `remote-${index}`),
    mode,
    host: mode === 'remote' ? String(item?.host ?? '') : '',
    port: mode === 'remote' ? Number(item?.port) || DEFAULT_REMOTE_PORT : DEFAULT_REMOTE_PORT,
    autoConnect: !!item?.autoConnect
  }
}

/**
 * Cibles de connexion des réglages : ce PC en premier (toujours présent), puis les PC distants.
 * Les réglages d'avant les connexions multiples (`mode`, `remoteHost`, `remotePort`, `autoConnect`)
 * sont repris.
 */
export function normalizeTargets(settings = {}) {
  let list = Array.isArray(settings.targets) ? settings.targets.map(target) : null
  if (!list) {
    const legacyRemote = settings.mode === 'remote'
    list = [{ mode: 'local', autoConnect: !legacyRemote && !!settings.autoConnect }]
    if (legacyRemote && String(settings.remoteHost ?? '').trim())
      list.push({
        key: 'remote-0',
        mode: 'remote',
        host: settings.remoteHost,
        port: settings.remotePort,
        autoConnect: !!settings.autoConnect
      })
    list = list.map(target)
  }
  const local = list.find((t) => t.mode === 'local') ?? target({ mode: 'local' }, 0)
  const seen = new Set()
  const remotes = list.filter((t) => {
    if (t.mode !== 'remote' || seen.has(t.key)) return false
    seen.add(t.key)
    return true
  })
  return [local, ...remotes]
}

/** Options de `connect` pour une cible. */
export const connectOptions = (t, apiPath) =>
  t.mode === 'remote' ? { apiPath, mode: 'remote', remoteHost: t.host, remotePort: t.port } : { apiPath, mode: 'local' }
