import { migrateToInstances } from '@azerxim/sulfur-sdk'
import { t } from '../shared/i18n'
import { liftRootFolder } from '../shared/folders'

/**
 * Configuration d'une version antérieure : instances uniques converties en instances (« Serveur 1 »…),
 * dossier racine des serveurs repris dans le chemin de leurs éléments (voir liftRootFolder).
 * Retourne la configuration inchangée s'il n'y a rien à convertir.
 */
export function migrateOpcuaConfig(config) {
  const migrated = migrateToInstances(config, {
    server: { sections: ['server', 'nodesets'], name: `${t('ui.server')} 1` },
    client: { sections: ['clientEndpoint', 'clientSecurity'], name: `${t('ui.client')} 1` }
  })
  if (!migrated || typeof migrated !== 'object') return migrated
  const servers = Object.keys(migrated).filter(
    (key) => key.startsWith('server:') && migrated[key]?.rootFolder !== undefined
  )
  if (!servers.length) return migrated
  const next = { ...migrated }
  for (const key of servers) next[key] = liftRootFolder(next[key])
  return next
}
