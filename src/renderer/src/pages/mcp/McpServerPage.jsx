import { useEffect, useMemo, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faRotate, faRotateRight, faTrashCan } from '@fortawesome/free-solid-svg-icons'
import { formatTime } from '@azerxim/sulfur-sdk'
import { Button, Card, ErrorBanner } from '@azerxim/sulfur-sdk/ui'
import { Explorer, HistoryCard } from '@modules/mcp/renderer/ClientPanel'
import { mcpServersApi, useMcpServers } from '../../mcp-servers'
import { useI18n } from '../../preferences'
import ServerForm from './ServerForm'
import { ServerStateDot, StartStopButton, serverTarget } from './parts'

const MAX_LOG = 500
const LEVELS = { info: 'text-slate-400', warn: 'text-amber-300', error: 'text-red-300' }

/** Journal du serveur : sortie d'erreur du processus, démarrage, arrêt, erreurs. */
function LogCard({ api }) {
  const { t } = useI18n()
  const [logs, setLogs] = useState([])
  useEffect(() => {
    api.logs().then(setLogs, () => {})
    return api.onLog((entry) => setLogs((l) => [...l.slice(-(MAX_LOG - 1)), entry]))
  }, [api])
  return (
    <Card
      id="mcpServers.server.log"
      title={t('mcpServers.server.log')}
      actions={
        <Button
          variant="ghost"
          size="icon"
          title={t('mcpServers.server.clearLog')}
          onClick={() => api.clearLogs().then(setLogs)}
        >
          <FontAwesomeIcon icon={faTrashCan} className="size-3.5" />
        </Button>
      }
    >
      {logs.length ? (
        <div className="max-h-80 group-data-resized/card:max-h-none overflow-auto font-mono text-xs">
          {logs
            .slice()
            .reverse()
            .map((l) => (
              <div key={l.id} className={`flex gap-3 py-0.5 ${LEVELS[l.level]}`}>
                <span className="shrink-0 text-slate-500 tabular-nums">{formatTime(l.time)}</span>
                <span className="break-all whitespace-pre-wrap select-text">{l.message}</span>
              </div>
            ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500">{t('mcpServers.server.emptyLog')}</p>
      )}
    </Card>
  )
}

/**
 * Page d'un serveur MCP installé : état, démarrage et arrêt, informations annoncées, explorateur des
 * outils, ressources et prompts, configuration, journal et historique des échanges.
 */
export default function McpServerPage({ serverId, onNavigate }) {
  const { t } = useI18n()
  const servers = useMcpServers()
  const server = servers.find((s) => s.id === serverId)
  const api = useMemo(() => mcpServersApi.server(serverId), [serverId])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [confirm, setConfirm] = useState(false)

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

  if (!server) {
    return <p className="p-4 text-sm text-slate-500">{t('mcpServers.server.missing')}</p>
  }
  const client = server.client
  const running = server.state === 'running'
  const info = client.serverInfo

  return (
    <div className="flex flex-col gap-4 p-4 *:shrink-0">
      <Card
        id="mcpServers.server.state"
        title={server.name}
        collapsible={false}
        actions={
          <>
            <ServerStateDot state={server.state} label={t(`mcpServers.states.${server.state}`)} />
            {running && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  title={t('ui.refresh')}
                  disabled={busy}
                  onClick={() => run(api.refresh)}
                >
                  <FontAwesomeIcon icon={faRotate} className="size-3.5" />
                </Button>
                <Button size="sm" disabled={busy} onClick={() => run(() => mcpServersApi.restart(server.id))}>
                  <FontAwesomeIcon icon={faRotateRight} className="size-3.5" /> {t('mcpServers.server.restart')}
                </Button>
              </>
            )}
            <StartStopButton
              server={server}
              busy={busy}
              onStart={() => run(() => mcpServersApi.start(server.id))}
              onStop={() => run(() => mcpServersApi.stop(server.id))}
            />
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="rounded-md bg-ink-950 px-3 py-2 font-mono text-xs break-all text-sulfur-300 select-text">
            <span className="text-slate-500">{server.transport.toUpperCase()} · </span>
            {serverTarget(server)}
          </div>
          {client.connected && (
            <div className="grid grid-cols-4 gap-3 text-sm">
              {[
                [t('mcpServers.server.serverInfo'), `${info?.name ?? '?'} ${info?.version ?? ''}`],
                [t('mcpServers.server.protocol'), client.protocolVersion],
                [t('mcpServers.server.pid'), server.pid ?? '—'],
                [t('mcpServers.server.since'), server.startedAt ? formatTime(server.startedAt) : '—']
              ].map(([label, value]) => (
                <div key={label}>
                  <div className="text-xs text-slate-500">{label}</div>
                  <div className="font-mono text-slate-200 select-text">{value}</div>
                </div>
              ))}
            </div>
          )}
          {client.connected && client.instructions && (
            <p className="rounded-md bg-ink-950 px-3 py-2 text-xs whitespace-pre-wrap text-slate-400 select-text">
              {client.instructions}
            </p>
          )}
          {server.state === 'error' && server.error && <ErrorBanner error={server.error} onClose={() => {}} />}
          <ErrorBanner error={error} onClose={() => setError(null)} />
        </div>
      </Card>

      {client.connected && <Explorer key={server.startedAt} api={api} status={client} run={run} />}

      <LogCard api={api} />

      <Card id="mcpServers.server.config" title={t('mcpServers.server.config')} defaultCollapsed={running}>
        <div className="flex flex-col gap-3">
          {running && <p className="text-xs text-amber-300">{t('mcpServers.server.restartToApply')}</p>}
          <ServerForm
            key={server.id}
            initial={server}
            onSave={(next) => mcpServersApi.save({ ...next, id: server.id })}
          />
          <div className="border-t border-ink-800 pt-3">
            {confirm ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-300">{t('mcpServers.server.removeWarning')}</span>
                <Button size="sm" onClick={() => setConfirm(false)}>
                  {t('mcpServers.form.cancel')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() =>
                    run(async () => {
                      await mcpServersApi.remove(server.id)
                      onNavigate('mcp-servers')
                    })
                  }
                >
                  <FontAwesomeIcon icon={faTrashCan} className="size-3.5" /> {t('mcpServers.confirmRemove')}
                </Button>
              </div>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>
                <FontAwesomeIcon icon={faTrashCan} className="size-3.5" /> {t('mcpServers.remove')}
              </Button>
            )}
          </div>
        </div>
      </Card>

      <HistoryCard api={api} />
    </div>
  )
}
