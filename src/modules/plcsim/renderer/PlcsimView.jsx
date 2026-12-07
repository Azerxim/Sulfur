import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faGear, faLayerGroup, faTableList, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'
import { Card, TabbedPage, usePersistentState, useStoredState } from '@azerxim/sulfur-sdk/ui'
import { plcsimApi } from './api'
import BulkCard from './BulkCard'
import ConnectionCard from './ConnectionCard'
import InstancesCard from './InstancesCard'
import VariablesCard from './VariablesCard'
import WatchesCard from './WatchesCard'
import { useTagTable } from './useTagTable'
import { t } from '../shared/i18n'

const INITIAL_STATUS = { supported: true, connected: false, instances: [], watches: [] }

export default function PlcsimView() {
  const [status, setStatus] = useState(INITIAL_STATUS)
  const [ui, setUi] = usePersistentState('plcsim', 'ui', { selected: '' })
  const [tab, setTab] = useStoredState('sulfur:tab:plcsim', 'config', ['config', 'variables', 'bulk'])

  useEffect(() => {
    plcsimApi.status().then(setStatus)
    return plcsimApi.onStatus(setStatus)
  }, [])

  const instances = status.instances ?? []
  // Instance choisie par sa référence (« PC/nom » pour un PC distant) ; un ancien choix par nom reste valable.
  const selected =
    instances.find((i) => i.ref === ui.selected) ??
    instances.find((i) => i.name === ui.selected) ??
    instances[0] ??
    null
  const select = (ref) => setUi((u) => ({ ...u, selected: ref }))
  // Table des variables partagée par les onglets Variables et Bulk.
  const tagTable = useTagTable(selected)

  if (!status.supported) {
    return (
      <div className="flex h-full flex-col gap-3 p-4">
        <Card title={t('plcsim.name')} collapsible={false}>
          <p className="flex items-center gap-2 text-sm text-slate-400">
            <FontAwesomeIcon icon={faTriangleExclamation} className="size-4 text-amber-300" /> {t('plcsim.windowsOnly')}
          </p>
        </Card>
      </div>
    )
  }

  return (
    <TabbedPage
      value={tab}
      onChange={setTab}
      tabs={[
        {
          id: 'config',
          label: t('plcsim.tabs.config'),
          icon: faGear,
          badge: <span className={`size-1.5 rounded-full ${status.connected ? 'bg-emerald-400' : 'bg-slate-600'}`} />
        },
        { id: 'variables', label: t('plcsim.tabs.variables'), icon: faTableList },
        { id: 'bulk', label: t('plcsim.tabs.bulk'), icon: faLayerGroup }
      ]}
    >
      <div className="-mr-2 flex min-h-0 flex-1 flex-col gap-3 overflow-auto pr-2">
        {tab === 'config' ? (
          <>
            <ConnectionCard status={status} />
            <InstancesCard status={status} selected={selected} onSelect={select} />
          </>
        ) : tab === 'variables' ? (
          <>
            <VariablesCard status={status} instance={selected} onSelect={select} tagTable={tagTable} />
            <WatchesCard status={status} />
          </>
        ) : (
          <>
            <BulkCard status={status} instance={selected} onSelect={select} tagTable={tagTable} />
            <WatchesCard status={status} />
          </>
        )}
      </div>
    </TabbedPage>
  )
}
