import { useEffect, useMemo, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faArrowsRotate,
  faChevronDown,
  faChevronRight,
  faEye,
  faEyeSlash,
  faFolderMinus,
  faFolderPlus,
  faPaperPlane,
  faPlug,
  faPlugCircleBolt,
  faXmark
} from '@fortawesome/free-solid-svg-icons'
import {
  Button,
  Card,
  ErrorBanner,
  Field,
  Input,
  SplitColumns,
  StatusDot,
  usePersistentState
} from '@azerxim/sulfur-sdk/ui'
import { instanceSection } from '@azerxim/sulfur-sdk'
import { DEFAULT_CLIENT_SECURITY, ROOT_NODES } from '../shared/constants'
import { opcuaApi } from './api'
import NodeTree from './NodeTree'
import ClientSecurity from './ClientSecurity'
import MethodCall from './MethodCall'
import HistoryView from './HistoryView'
import EventsCard from './EventsCard'
import StructEditor, { isStructured } from './StructEditor'
import CopyButton from './CopyButton'
import ChangesCard from './ChangesCard'
import { flattenValue, hasFields } from '../shared/flatten'
import { t } from '../shared/i18n'
import { formatTime, formatValue } from './format'

export default function ClientPanel({ instance, status }) {
  const api = useMemo(() => opcuaApi.client(instance.id), [instance.id])
  const [endpoint, setEndpoint] = usePersistentState(
    'opcua',
    instanceSection('clientEndpoint', instance.id),
    'opc.tcp://localhost:4840/UA/Sulfur'
  )
  // Le mot de passe n'est jamais enregistré.
  const [security, setSecurity] = usePersistentState(
    'opcua',
    instanceSection('clientSecurity', instance.id),
    DEFAULT_CLIENT_SECURITY,
    {
      persist: (s) => ({ ...s, password: '' })
    }
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState(null)
  const [details, setDetails] = useState(null)
  const [writeValue, setWriteValue] = useState('')
  /** Valeur structurée en cours d'édition champ par champ (null si la valeur n'est pas structurée). */
  const [structDraft, setStructDraft] = useState(null)
  const [live, setLive] = useState({})
  /** Variables structurées surveillées dont les champs sont repliés (dépliés par défaut). */
  const [collapsed, setCollapsed] = useState(() => new Set())
  const toggleFields = (nodeId) =>
    setCollapsed((c) => {
      const next = new Set(c)
      if (!next.delete(nodeId)) next.add(nodeId)
      return next
    })
  const [treeKey, setTreeKey] = useState(0)
  /** Résultat de la dernière surveillance d'un dossier (nombre de variables, liste tronquée). */
  const [folderInfo, setFolderInfo] = useState(null)
  const connected = status.connected

  useEffect(
    () => api.onData((change) => setLive((l) => ({ ...l, [change.nodeId]: { ...l[change.nodeId], ...change } }))),
    [api]
  )

  useEffect(() => {
    if (!connected) {
      setSelected(null)
      setDetails(null)
      setLive({})
    }
  }, [connected])

  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      return await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function select(node) {
    setSelected(node)
    setDetails(null)
    setFolderInfo(null)
    if (node.nodeClass !== 'Variable') return
    const d = await run(() => api.read(node.nodeId))
    if (d) {
      setDetails(d)
      setWriteValue(formatValue(d.value))
      setStructDraft(isStructured(d.value) ? d.value : null)
    }
  }

  const refresh = () => select(selected)
  const write = () =>
    run(async () => {
      await api.write(selected.nodeId, structDraft !== null ? JSON.stringify(structDraft) : writeValue)
      const d = await api.read(selected.nodeId)
      setDetails(d)
      if (structDraft !== null && isStructured(d.value)) setStructDraft(d.value)
    })

  /**
   * Informations du nœud sélectionné : libellé, texte affiché, texte copié (valeur structurée en JSON
   * indenté, horodatage complet ISO 8601) et style.
   */
  const nodeInfo = !selected
    ? []
    : [
        { label: 'NodeId', shown: selected.nodeId, className: 'font-mono text-slate-200' },
        { label: 'BrowseName', shown: selected.browseName, className: 'font-mono text-slate-200' },
        selected.path && { label: t('opcua.client.path'), shown: selected.path, className: 'font-mono text-slate-200' },
        { label: 'DisplayName', shown: selected.displayName, className: 'text-slate-200' },
        { label: t('opcua.client.nodeClass'), shown: selected.nodeClass, className: 'text-slate-200' },
        ...(details
          ? [
              {
                label: t('ui.value'),
                shown: formatValue(details.value),
                copy:
                  details.value !== null && typeof details.value === 'object'
                    ? JSON.stringify(details.value, null, 2)
                    : formatValue(details.value),
                className: 'font-mono text-sulfur-300'
              },
              { label: t('ui.type'), shown: details.dataType, className: 'text-slate-200' },
              { label: t('ui.status'), shown: details.statusCode, className: 'text-slate-200' },
              {
                label: t('ui.timestamp'),
                shown: formatTime(details.sourceTimestamp),
                copy: details.sourceTimestamp ?? '',
                className: 'text-slate-200'
              },
              details.description && {
                label: t('opcua.client.description'),
                shown: details.description,
                className: 'text-slate-200'
              }
            ]
          : [])
      ]
        .filter(Boolean)
        .map((row) => ({ ...row, copy: row.copy ?? String(row.shown ?? '') }))
  /** Toutes les informations, une ligne « libellé : valeur » chacune. */
  const allInfo = () => nodeInfo.map((row) => `${row.label}: ${row.copy}`).join('\n')

  const isMonitored = selected && status.monitored?.includes(selected.nodeId)
  const labelOf = (node) => node.path || node.displayName
  const toggleMonitor = () =>
    run(() =>
      isMonitored
        ? api.unsubscribe(selected.nodeId).then(() => dropLive(selected.nodeId))
        : api.subscribe(selected.nodeId, labelOf(selected))
    )
  const isFolder = selected?.nodeClass === 'Object'
  /** Variables du dossier sélectionné et de ses sous-dossiers. */
  const monitorFolder = () =>
    run(async () => setFolderInfo(await api.subscribeFolder(selected.nodeId, labelOf(selected))))
  const unmonitorFolder = () =>
    run(async () => {
      const before = new Set(status.monitored)
      const { removed } = await api.unsubscribeFolder(selected.nodeId)
      setFolderInfo({ removed })
      const { monitored } = await api.status()
      for (const nodeId of before) if (!monitored.includes(nodeId)) dropLive(nodeId)
    })
  const dropLive = (nodeId) =>
    setLive((l) => {
      const { [nodeId]: _, ...rest } = l
      return rest
    })

  return (
    <div className="-mr-2 flex min-h-0 flex-1 flex-col gap-4 overflow-auto pr-2">
      <Card
        id="opcua.client.connection"
        title={t('ui.connection')}
        className="shrink-0"
        actions={
          <StatusDot
            on={connected}
            label={
              connected && status.security
                ? t('opcua.client.connectedWith', {
                    security: `${status.security.mode}${status.security.mode !== 'None' ? ` / ${status.security.policy}` : ''}`
                  })
                : connected
                  ? t('ui.connected')
                  : t('ui.disconnected')
            }
          />
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-end gap-3">
            <Field label={t('opcua.client.endpoint')} className="flex-1">
              <Input
                className="font-mono"
                value={endpoint}
                disabled={connected || busy}
                onChange={(e) => setEndpoint(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !connected && run(() => api.connect(endpoint, security))}
              />
            </Field>
            {connected ? (
              <Button variant="danger" disabled={busy} onClick={() => run(api.disconnect)}>
                <FontAwesomeIcon icon={faPlug} className="size-4" /> {t('ui.disconnect')}
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={busy || !endpoint}
                onClick={() => run(() => api.connect(endpoint, security))}
              >
                <FontAwesomeIcon icon={faPlugCircleBolt} className="size-4" />{' '}
                {busy ? t('ui.connecting') : t('ui.connect')}
              </Button>
            )}
          </div>
          <ClientSecurity
            api={api}
            value={security}
            onChange={setSecurity}
            endpoint={endpoint}
            locked={connected || busy}
            onError={setError}
          />
          <ErrorBanner error={error} onClose={() => setError(null)} />
        </div>
      </Card>

      <SplitColumns id="opcua.client.layout" sizes={[1, 2]} min={260} className="min-h-[36rem] flex-1 shrink-0">
        <Card
          id="opcua.client.tree"
          title={t('opcua.client.addressSpace')}
          actions={
            <Button
              variant="ghost"
              size="icon"
              disabled={!connected}
              title={t('opcua.client.reload')}
              onClick={() => setTreeKey((k) => k + 1)}
            >
              <FontAwesomeIcon icon={faArrowsRotate} className="size-3.5" />
            </Button>
          }
        >
          <div className="h-full overflow-auto">
            {connected ? (
              <NodeTree api={api} key={treeKey} roots={ROOT_NODES} selectedId={selected?.nodeId} onSelect={select} />
            ) : (
              <p className="text-sm text-slate-500">{t('opcua.client.connectToBrowse')}</p>
            )}
          </div>
        </Card>

        <div className="flex min-h-0 flex-col gap-4">
          <Card
            id="opcua.client.node"
            title={t('opcua.client.selectedNode')}
            actions={
              (isFolder && connected && (
                <>
                  <CopyButton text={allInfo} label={t('opcua.client.copyAll')} title={t('opcua.client.copyAllHint')} />
                  <Button variant="ghost" size="sm" disabled={busy} onClick={unmonitorFolder}>
                    <FontAwesomeIcon icon={faFolderMinus} className="size-3.5" /> {t('opcua.client.unmonitorFolder')}
                  </Button>
                  <Button size="sm" disabled={busy} title={t('opcua.client.monitorFolderHint')} onClick={monitorFolder}>
                    <FontAwesomeIcon icon={faFolderPlus} className="size-3.5" /> {t('opcua.client.monitorFolder')}
                  </Button>
                </>
              )) ||
              (selected && (
                <>
                  <CopyButton text={allInfo} label={t('opcua.client.copyAll')} title={t('opcua.client.copyAllHint')} />
                  {details && (
                    <Button variant="ghost" size="sm" onClick={refresh}>
                      <FontAwesomeIcon icon={faArrowsRotate} className="size-3.5" /> {t('opcua.client.read')}
                    </Button>
                  )}
                  {details && (
                    <Button size="sm" onClick={toggleMonitor}>
                      {isMonitored ? (
                        <FontAwesomeIcon icon={faEyeSlash} className="size-3.5" />
                      ) : (
                        <FontAwesomeIcon icon={faEye} className="size-3.5" />
                      )}
                      {isMonitored ? t('opcua.client.unmonitor') : t('opcua.client.monitor')}
                    </Button>
                  )}
                </>
              ))
            }
          >
            {!selected ? (
              <p className="text-sm text-slate-500">{t('opcua.client.selectNode')}</p>
            ) : (
              <div className="flex h-full flex-col gap-4 overflow-auto">
                <dl className="grid grid-cols-[120px_1fr_auto] items-start gap-x-4 gap-y-0.5 text-sm">
                  {nodeInfo.map(({ label, shown, copy, className }) => (
                    <div key={label} className="group contents">
                      <dt className="py-1 text-slate-500">{label}</dt>
                      <dd className={`py-1 break-all select-text ${className}`}>{shown}</dd>
                      <dd>
                        <CopyButton
                          text={copy}
                          title={t('opcua.client.copyField', { field: label })}
                          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                        />
                      </dd>
                    </div>
                  ))}
                </dl>
                {folderInfo && (
                  <p className="text-xs text-slate-400">
                    {folderInfo.removed !== undefined
                      ? t('opcua.client.folderRemoved', { count: folderInfo.removed })
                      : t('opcua.client.folderAdded', { count: folderInfo.added, found: folderInfo.found })}
                    {folderInfo.truncated && ` ${t('opcua.client.folderTruncated', { max: folderInfo.found })}`}
                  </p>
                )}
                {details?.structureError && (
                  <p className="text-xs text-amber-400">
                    {details.structureError}
                    {details.members && ` ${t('opcua.client.structMembers')}`}
                  </p>
                )}
                {details?.writable && structDraft !== null && (
                  <div className="flex flex-col gap-2">
                    <span className="text-xs text-slate-400">{t('opcua.client.structEdit')}</span>
                    <StructEditor value={structDraft} onChange={setStructDraft} disabled={busy} />
                    <div className="flex gap-2">
                      <Button variant="primary" disabled={busy} onClick={write}>
                        <FontAwesomeIcon icon={faPaperPlane} className="size-4" /> {t('opcua.client.write')}
                      </Button>
                      <Button disabled={busy} onClick={() => setStructDraft(details.value)}>
                        {t('opcua.client.structReset')}
                      </Button>
                    </div>
                  </div>
                )}
                {details?.writable && structDraft === null && (
                  <div className="flex items-end gap-2">
                    <Field label={t('opcua.client.newValue')} className="flex-1">
                      <Input
                        className="font-mono"
                        value={writeValue}
                        onChange={(e) => setWriteValue(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && write()}
                      />
                    </Field>
                    <Button variant="primary" disabled={busy} onClick={write}>
                      <FontAwesomeIcon icon={faPaperPlane} className="size-4" /> {t('opcua.client.write')}
                    </Button>
                  </div>
                )}
                {details?.historizing && (
                  <HistoryView api={api} key={selected.nodeId} nodeId={selected.nodeId} onError={setError} />
                )}
                {selected.nodeClass === 'Method' && (
                  <MethodCall api={api} key={selected.nodeId} nodeId={selected.nodeId} onError={setError} />
                )}
              </div>
            )}
          </Card>

          <Card
            id="opcua.client.monitoring"
            title={t('ui.monitoring', { count: status.monitored?.length ?? 0 })}
            className="flex-1"
          >
            <div className="h-full overflow-auto">
              {!status.monitored?.length ? (
                <p className="text-sm text-slate-500">{t('opcua.client.noMonitored')}</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-slate-500">
                    <tr>
                      <th className="pb-2 font-medium">{t('opcua.client.node')}</th>
                      <th className="pb-2 font-medium">{t('ui.value')}</th>
                      <th className="pb-2 font-medium">{t('ui.status')}</th>
                      <th className="pb-2 font-medium">{t('ui.timestamp')}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody className="font-mono text-[13px]">
                    {status.monitored.map((nodeId) => {
                      const d = live[nodeId] ?? {}
                      // Structure : une ligne par champ (sous-structures et tableaux de structures à plat).
                      const fields = hasFields(d.value) ? flattenValue(d.value) : null
                      const open = fields && !collapsed.has(nodeId)
                      return [
                        <tr key={nodeId} className="group border-t border-ink-800">
                          <td className="py-1.5 pr-3 break-all text-slate-300" title={nodeId}>
                            {fields && (
                              <button
                                type="button"
                                className="mr-1 inline-grid size-4 place-items-center align-middle text-slate-500 hover:text-slate-200"
                                aria-expanded={open}
                                title={open ? t('opcua.client.hideFields') : t('opcua.client.showFields')}
                                onClick={() => toggleFields(nodeId)}
                              >
                                <FontAwesomeIcon icon={open ? faChevronDown : faChevronRight} className="size-3" />
                              </button>
                            )}
                            {status.labels?.[nodeId] ?? nodeId}
                            <CopyButton
                              text={nodeId}
                              title={t('opcua.client.copyField', { field: 'NodeId' })}
                              className="ml-1 size-6! align-middle opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                            />
                          </td>
                          <td className="py-1.5 pr-3 text-sulfur-300 tabular-nums">
                            {fields ? (
                              <span className="text-xs text-slate-500">
                                {t('opcua.client.fieldCount', { count: fields.length })}
                              </span>
                            ) : (
                              formatValue(d.value)
                            )}
                          </td>
                          <td className="py-1.5 pr-3 text-slate-400">{d.statusCode ?? '—'}</td>
                          <td className="py-1.5 pr-3 text-slate-400 tabular-nums">{formatTime(d.sourceTimestamp)}</td>
                          <td className="py-1.5 text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              title={t('ui.remove2')}
                              onClick={() => run(() => api.unsubscribe(nodeId).then(() => dropLive(nodeId)))}
                            >
                              <FontAwesomeIcon icon={faXmark} className="size-3.5" />
                            </Button>
                          </td>
                        </tr>,
                        ...(open
                          ? fields.map((field) => (
                              <tr key={`${nodeId}${field.path}`} className="group/field text-xs">
                                <td className="py-0.5 pr-3 pl-6 break-all text-slate-400">
                                  <span className="border-l border-ink-700 pl-2">{field.path}</span>
                                </td>
                                <td className="py-0.5 pr-3 break-all text-sulfur-300 tabular-nums" colSpan={3}>
                                  {formatValue(field.value)}
                                  <CopyButton
                                    text={formatValue(field.value)}
                                    title={t('opcua.client.copyField', { field: field.path })}
                                    className="ml-1 size-5! align-middle opacity-0 group-hover/field:opacity-100 focus-visible:opacity-100"
                                  />
                                </td>
                                <td />
                              </tr>
                            ))
                          : [])
                      ]
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </Card>
        </div>
      </SplitColumns>

      <ChangesCard api={api} onError={setError} />
      <EventsCard api={api} connected={connected} subscribed={!!status.events} onError={setError} />
    </div>
  )
}
