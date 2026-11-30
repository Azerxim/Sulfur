import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowRight, faFileImport, faMagnifyingGlass, faPlus, faTrashCan } from '@fortawesome/free-solid-svg-icons'
import { Button, Card, Checkbox, ErrorBanner } from '@azerxim/sulfur-sdk/ui'
import { mcpServersApi, serverPageId, useMcpServers } from '../../mcp-servers'
import { useI18n } from '../../preferences'
import ServerForm from './ServerForm'
import { ServerStateDot, StartStopButton, serverTarget } from './parts'

/** Serveurs déclarés dans les clients IA de la machine (Claude Code, Claude Desktop…), à importer. */
function ImportCard({ onImported, onClose }) {
  const { t } = useI18n()
  const [found, setFound] = useState(null)
  const [selected, setSelected] = useState(new Set())
  const [error, setError] = useState(null)

  const show = (list) => {
    setFound(list)
    setSelected(new Set(list.filter((s) => !s.imported).map((s) => `${s.source}/${s.name}`)))
  }
  const search = () => {
    setError(null)
    return mcpServersApi.discover().then(show, (err) => setError(err.message))
  }
  // Recherche à l'ouverture.
  useEffect(() => {
    let active = true
    mcpServersApi.discover().then(
      (list) => active && show(list),
      (err) => active && setError(err.message)
    )
    return () => {
      active = false
    }
  }, [])

  const key = (s) => `${s.source}/${s.name}`
  const toggle = (s) =>
    setSelected((set) => {
      const next = new Set(set)
      if (next.has(key(s))) next.delete(key(s))
      else next.add(key(s))
      return next
    })
  const importSelected = async () => {
    try {
      const added = await mcpServersApi.import(found.filter((s) => selected.has(key(s))))
      onImported(added)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <Card id="mcpServers.import" title={t('mcpServers.import.title')} collapsible={false}>
      <div className="flex flex-col gap-3">
        <p className="text-xs text-slate-500">{t('mcpServers.import.hint')}</p>
        {found?.length === 0 && <p className="text-sm text-slate-500">{t('mcpServers.import.none')}</p>}
        {found?.length > 0 && (
          <div className="flex flex-col divide-y divide-ink-800">
            {found.map((s) => (
              <div key={key(s)} className="flex items-center gap-3 py-1.5">
                <Checkbox
                  label=""
                  aria-label={s.name}
                  checked={selected.has(key(s))}
                  disabled={s.imported}
                  onChange={() => toggle(s)}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-slate-200">
                    {s.name} <span className="text-xs text-slate-500">· {s.source}</span>
                    {s.imported && (
                      <span className="ml-2 text-xs text-emerald-300">{t('mcpServers.import.already')}</span>
                    )}
                  </div>
                  <div className="truncate font-mono text-xs text-slate-500" title={serverTarget(s)}>
                    {s.transport.toUpperCase()} · {serverTarget(s)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        <ErrorBanner error={error} onClose={() => setError(null)} />
        <div className="flex gap-2">
          <Button variant="primary" disabled={!selected.size} onClick={importSelected}>
            <FontAwesomeIcon icon={faFileImport} className="size-4" />{' '}
            {t('mcpServers.import.import', { count: selected.size })}
          </Button>
          <Button onClick={search}>
            <FontAwesomeIcon icon={faMagnifyingGlass} className="size-4" /> {t('mcpServers.import.search')}
          </Button>
          <Button onClick={onClose}>{t('mcpServers.form.cancel')}</Button>
        </div>
      </div>
    </Card>
  )
}

/**
 * Gestion des serveurs MCP installés sur la machine : liste avec leur état, démarrage et arrêt,
 * ajout, import depuis les clients IA, suppression. Chaque serveur a sa page (barre latérale).
 */
export default function McpServersPage({ onNavigate }) {
  const { t } = useI18n()
  const servers = useMcpServers()
  const [panel, setPanel] = useState(null)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [confirm, setConfirm] = useState(null)

  async function run(id, action) {
    setBusy(id)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-4 p-4 *:shrink-0">
      {panel === 'add' && (
        <Card id="mcpServers.add" title={t('mcpServers.add')} collapsible={false}>
          <ServerForm
            saveLabel={t('mcpServers.form.add')}
            onCancel={() => setPanel(null)}
            onSave={async (server) => {
              const saved = await mcpServersApi.save(server)
              setPanel(null)
              onNavigate(serverPageId(saved.id))
            }}
          />
        </Card>
      )}
      {panel === 'import' && (
        <ImportCard
          onClose={() => setPanel(null)}
          onImported={(added) => {
            setPanel(null)
            if (added.length === 1) onNavigate(serverPageId(added[0]))
          }}
        />
      )}

      <Card
        id="mcpServers.list"
        title={t('mcpServers.list', { count: servers.length })}
        collapsible={false}
        actions={
          <>
            <Button size="sm" onClick={() => setPanel('import')}>
              <FontAwesomeIcon icon={faFileImport} className="size-3.5" /> {t('mcpServers.import.open')}
            </Button>
            <Button size="sm" variant="primary" onClick={() => setPanel('add')}>
              <FontAwesomeIcon icon={faPlus} className="size-3.5" /> {t('mcpServers.add')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {servers.length ? (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="pb-2 font-medium">{t('mcpServers.columns.server')}</th>
                  <th className="pb-2 font-medium">{t('mcpServers.columns.target')}</th>
                  <th className="pb-2 text-right font-medium">{t('mcpServers.columns.tools')}</th>
                  <th className="pb-2">
                    <span className="sr-only">{t('mcpServers.columns.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {servers.map((s) => (
                  <tr key={s.id} className="border-t border-ink-800 align-middle">
                    <td className="py-2">
                      <ServerStateDot
                        state={s.state}
                        label={<span className="text-sm text-slate-200">{s.name}</span>}
                      />
                      {s.error && <div className="mt-0.5 text-xs text-red-300">{s.error}</div>}
                    </td>
                    <td className="max-w-0 py-2">
                      <div className="truncate font-mono text-xs text-slate-400" title={serverTarget(s)}>
                        <span className="text-slate-500">{s.transport.toUpperCase()} · </span>
                        {serverTarget(s)}
                      </div>
                    </td>
                    <td className="py-2 text-right text-slate-300 tabular-nums">
                      {s.client.connected ? s.client.tools.length : '—'}
                    </td>
                    <td className="py-2 pl-3">
                      <div className="flex justify-end gap-1.5">
                        <StartStopButton
                          server={s}
                          busy={busy === s.id}
                          onStart={() => run(s.id, () => mcpServersApi.start(s.id))}
                          onStop={() => run(s.id, () => mcpServersApi.stop(s.id))}
                        />
                        <Button size="sm" title={t('mcpServers.open')} onClick={() => onNavigate(serverPageId(s.id))}>
                          <FontAwesomeIcon icon={faArrowRight} className="size-3.5" />
                        </Button>
                        {confirm === s.id ? (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => run(s.id, () => mcpServersApi.remove(s.id)).then(() => setConfirm(null))}
                          >
                            {t('mcpServers.confirmRemove')}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            title={t('mcpServers.remove')}
                            onClick={() => setConfirm(s.id)}
                          >
                            <FontAwesomeIcon icon={faTrashCan} className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-slate-500">{t('mcpServers.empty')}</p>
          )}
          <ErrorBanner error={error} onClose={() => setError(null)} />
          <p className="text-xs text-slate-500">{t('mcpServers.hint')}</p>
        </div>
      </Card>
    </div>
  )
}
