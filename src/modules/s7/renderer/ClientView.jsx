import { instanceSection } from '@azerxim/sulfur-sdk'
import { Tabs, usePersistentState } from '@azerxim/sulfur-sdk/ui'
import ClientPanel from './ClientPanel'
import PlusClientPanel from './plus/PlusClientPanel'
import { t } from '../shared/i18n'

/** État vide du client S7CommPlus (avant le premier état reçu). */
const NO_PLUS = { connected: false, watches: [] }

/**
 * Client S7 : choix du protocole (enregistré en section `clientProtocol:<id>`), puis le panneau
 * S7comm (adresses absolues) ou S7CommPlus (TLS 1.3, accès symbolique). Pendant une connexion, le
 * protocole connecté est affiché et ne peut pas être changé.
 */
export default function ClientView({ instance, status }) {
  const [protocol, setProtocol] = usePersistentState('s7', instanceSection('clientProtocol', instance.id), 's7comm')
  const connected = status.protocol ?? null
  const shown = connected ?? (protocol === 's7plus' ? 's7plus' : 's7comm')

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          value={shown}
          onChange={(value) => !connected && setProtocol(value)}
          tabs={[
            { id: 's7comm', label: 'S7comm' },
            { id: 's7plus', label: 'S7CommPlus' }
          ]}
        />
        <span className="text-xs text-slate-500">
          {connected ? t('s7.client.protocolLocked') : t(`s7.client.protocolHints.${shown}`)}
        </span>
      </div>
      {shown === 's7plus' ? (
        <PlusClientPanel instance={instance} status={status.plus ?? NO_PLUS} />
      ) : (
        <ClientPanel instance={instance} status={{ ...status, connected: connected === 's7comm' }} />
      )}
    </div>
  )
}
