import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCopy, faKey, faPlay, faStop, faTrashCan } from '@fortawesome/free-solid-svg-icons'
import { Button, Card, CommitInput, ErrorBanner, Field, Input, SplitColumns, StatusDot } from '@azerxim/sulfur-sdk/ui'
import { formatTime } from '@azerxim/sulfur-sdk'
import { MAX_LOG } from '../shared/constants'
import { t } from '../shared/i18n'

const LEVELS = { info: 'text-slate-400', warn: 'text-amber-300', error: 'text-red-300' }

export const textareaClass =
  'w-full rounded-md border border-ink-800 bg-ink-950 px-3 py-2 font-mono text-xs text-slate-100 transition-colors placeholder:text-slate-600 hover:border-ink-700 focus:border-sulfur-400 focus:ring-2 focus:ring-sulfur-400/20 focus:outline-none disabled:opacity-50'

/** Zone de texte qui ne valide qu'à la sortie du champ (Échap annule). */
export function CommitTextarea({ value, onCommit, className = '', ...props }) {
  const [draft, setDraft] = useState(String(value ?? ''))
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (!editing) setDraft(String(value ?? ''))
  }, [value, editing])
  return (
    <textarea
      {...props}
      className={`${textareaClass} ${className}`}
      value={draft}
      onFocus={() => setEditing(true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setEditing(false)
        if (draft !== String(value ?? '')) onCommit(draft)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setDraft(String(value ?? ''))
      }}
    />
  )
}

/** JSON lisible (bloc sélectionnable). */
export function JsonBlock({ value, className = '' }) {
  return (
    <pre
      className={`overflow-auto rounded-md bg-ink-950 p-3 font-mono text-xs text-slate-200 select-text ${className}`}
    >
      {JSON.stringify(value, null, 2)}
    </pre>
  )
}

/** Bouton « copier dans le presse-papiers ». */
export function CopyButton({ text }) {
  return (
    <Button variant="ghost" size="icon" title={t('ui.copy')} onClick={() => navigator.clipboard.writeText(text)}>
      <FontAwesomeIcon icon={faCopy} className="size-3.5" />
    </Button>
  )
}

/** Jeton aléatoire pour l'authentification « Bearer ». */
export const newToken = () => crypto.randomUUID().replaceAll('-', '')

/**
 * Configuration d'écoute d'un serveur MCP (interface, port, chemin, jeton), démarrage et arrêt, adresse
 * à donner aux clients. `children` : réglages propres au rôle.
 */
export function EndpointCard({ id, title, api, status, config, update, busy, run, error, setError, live, children }) {
  const running = status.running
  return (
    <Card
      id={id}
      title={title}
      className="shrink-0"
      actions={
        <>
          <StatusDot
            on={running}
            label={
              running
                ? t('mcp.endpoint.running', { count: status.requests ?? 0, sessions: status.sessions?.length ?? 0 })
                : t('ui.stopped')
            }
          />
          {running ? (
            <Button variant="danger" size="sm" disabled={busy} onClick={() => run(api.stop)}>
              <FontAwesomeIcon icon={faStop} className="size-3.5" /> {t('ui.stop')}
            </Button>
          ) : (
            <Button variant="primary" size="sm" disabled={busy} onClick={() => run(() => api.start(config))}>
              <FontAwesomeIcon icon={faPlay} className="size-3.5" /> {busy ? t('ui.starting') : t('ui.start')}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-[2fr_1fr_1.5fr_3fr] items-end gap-4">
          <Field label={t('mcp.endpoint.host')}>
            <Input value={config.host} disabled={running || busy} onChange={(e) => update({ host: e.target.value })} />
          </Field>
          <Field label={t('mcp.endpoint.port')}>
            <Input
              type="number"
              value={config.port}
              disabled={running || busy}
              onChange={(e) => update({ port: Number(e.target.value) })}
            />
          </Field>
          <Field label={t('mcp.endpoint.path')}>
            <Input
              className="font-mono"
              value={config.path}
              disabled={running || busy}
              onChange={(e) => update({ path: e.target.value })}
            />
          </Field>
          <Field label={t('mcp.endpoint.token')}>
            <div className="flex gap-2">
              <CommitInput
                className="font-mono"
                value={config.token}
                placeholder={t('mcp.endpoint.noToken')}
                onCommit={(token) => {
                  update({ token })
                  if (running) live(() => api.update({ token }))
                }}
              />
              <Button
                className="shrink-0"
                size="icon"
                title={t('mcp.endpoint.generateToken')}
                onClick={() => {
                  const token = newToken()
                  update({ token })
                  if (running) live(() => api.update({ token }))
                }}
              >
                <FontAwesomeIcon icon={faKey} className="size-3.5" />
              </Button>
            </div>
          </Field>
        </div>
        {children}
        {status.endpoint && (
          <div className="flex items-center gap-2 rounded-md bg-ink-950 px-3 py-2 font-mono text-sm text-sulfur-300">
            <span className="select-text">{status.endpoint}</span>
            <span className="ml-auto">
              <CopyButton text={status.endpoint} />
            </span>
          </div>
        )}
        <p className="text-xs text-slate-500">{t('mcp.endpoint.hint')}</p>
        <ErrorBanner error={error} onClose={() => setError(null)} />
      </div>
    </Card>
  )
}

/** Sessions ouvertes par les clients et journal des requêtes, avec le détail JSON-RPC de chacune. */
export function ActivityCards({ id, api, status }) {
  const [logs, setLogs] = useState([])
  useEffect(() => {
    api.logs().then(setLogs)
    return api.onLog((entry) => setLogs((l) => [...l.slice(-(MAX_LOG - 1)), entry]))
  }, [api])
  const sessions = status.sessions ?? []
  return (
    <SplitColumns id={`${id}.activity`} sizes={[1, 1.6]} className="shrink-0">
      <Card id={`${id}.sessions`} title={t('mcp.activity.sessions', { count: sessions.length })}>
        {sessions.length ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="pb-2 font-medium">{t('mcp.activity.client')}</th>
                <th className="pb-2 font-medium">{t('mcp.activity.version')}</th>
                <th className="pb-2 text-right font-medium">{t('mcp.activity.requests')}</th>
                <th className="pb-2 pl-3 text-right font-medium">{t('mcp.activity.last')}</th>
              </tr>
            </thead>
            <tbody className="font-mono text-[13px]">
              {sessions.map((s) => (
                <tr key={s.id} className="border-t border-ink-800" title={s.id}>
                  <td className="py-1.5 text-slate-200">
                    {s.clientInfo ? `${s.clientInfo.name ?? '?'} ${s.clientInfo.version ?? ''}` : '?'}
                  </td>
                  <td className="py-1.5 text-slate-400">{s.protocolVersion}</td>
                  <td className="py-1.5 text-right text-slate-300 tabular-nums">{s.requests}</td>
                  <td className="py-1.5 pl-3 text-right text-slate-400 tabular-nums">{formatTime(s.last)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-500">
            {status.running ? t('mcp.activity.noSession') : t('mcp.activity.stopped')}
          </p>
        )}
      </Card>
      <Card
        id={`${id}.log`}
        title={t('mcp.activity.log')}
        actions={
          <Button
            variant="ghost"
            size="icon"
            title={t('mcp.activity.clear')}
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
                <LogLine key={l.id} entry={l} />
              ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">{t('mcp.activity.empty')}</p>
        )}
      </Card>
    </SplitColumns>
  )
}

function LogLine({ entry }) {
  const line = (
    <span className={`flex gap-3 py-0.5 ${LEVELS[entry.level]}`}>
      <span className="shrink-0 text-slate-500 tabular-nums">{formatTime(entry.time)}</span>
      <span className="break-all select-text">{entry.message}</span>
    </span>
  )
  if (!entry.detail) return line
  return (
    <details>
      <summary className="cursor-pointer list-none">{line}</summary>
      <JsonBlock value={entry.detail} className="my-1 max-h-64" />
    </details>
  )
}
