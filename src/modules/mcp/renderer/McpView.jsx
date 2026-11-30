import { useEffect, useState } from 'react'
import { faComputer, faServer } from '@fortawesome/free-solid-svg-icons'
import { InstancesPage, useInstanceStatuses } from '@azerxim/sulfur-sdk/ui'
import ServerPanel from './ServerPanel'
import ClientPanel from './ClientPanel'
import { t } from '../shared/i18n'

/** États au repos, avant la première lecture. */
const IDLE = {
  server: { running: false, sessions: [] },
  client: { connected: false }
}

/** Serveur de pilotage de l'application (Paramètres → Pilotage IA) en marche : son adresse, sinon null. */
function useControlEndpoint() {
  const [endpoint, setEndpoint] = useState(null)
  useEffect(() => {
    const apply = (state) => setEndpoint(state?.status?.running ? state.status.endpoint : null)
    // Service absent (version de Sulfur sans pilotage) : rien à proposer.
    window.sulfur.invoke('ai-control:state').then(apply, () => {})
    return window.sulfur.on('ai-control:status', apply)
  }, [])
  return endpoint
}

/** Page du module : un onglet par instance (aucune par défaut). */
export default function McpView() {
  const serverStatuses = useInstanceStatuses('mcp', 'server')
  const clientStatuses = useInstanceStatuses('mcp', 'client')
  const controlEndpoint = useControlEndpoint()
  const statuses = { ...serverStatuses, ...clientStatuses }
  // Serveurs démarrés dans Sulfur : les clients proposent de s'y connecter.
  const localServers = [
    ...Object.values(serverStatuses).filter((s) => s.running && s.endpoint),
    ...(controlEndpoint
      ? [{ instance: 'ai-control', name: t('mcp.client.controlServer'), endpoint: controlEndpoint }]
      : [])
  ]
  const roles = [
    { role: 'server', label: t('mcp.roles.server'), icon: faServer },
    { role: 'client', label: t('ui.client'), icon: faComputer }
  ]
  return (
    <InstancesPage moduleId="mcp" roles={roles} statuses={statuses} emptyHint={t('mcp.emptyHint')}>
      {(instance) => {
        const status = statuses[instance.id] ?? IDLE[instance.role]
        return instance.role === 'server' ? (
          <ServerPanel instance={instance} status={status} />
        ) : (
          <ClientPanel instance={instance} status={status} localServers={localServers} />
        )
      }}
    </InstancesPage>
  )
}
