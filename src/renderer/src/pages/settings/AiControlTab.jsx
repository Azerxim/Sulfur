import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBroom, faCopy, faKey, faRotate, faTrashCan, faXmark } from '@fortawesome/free-solid-svg-icons'
import { formatTime } from '@azerxim/sulfur-sdk'
import { Button, Card, CommitInput, ErrorBanner, Input, StatusDot } from '@azerxim/sulfur-sdk/ui'
import { useAiControl } from '../../ai-control'
import { useI18n } from '../../preferences'
import { SettingRow, Switch } from './shared'

const LEVELS = { info: 'text-slate-400', warn: 'text-amber-300', error: 'text-red-300' }

/** Adresse annoncée aux clients (même règle que endpointUrl du process principal). */
function previewUrl({ host, port, path }) {
  const h = String(host ?? '').trim()
  const shown = !h || h === '0.0.0.0' ? '127.0.0.1' : h === '::' ? '[::1]' : h.includes(':') ? `[${h}]` : h
  const p = String(path ?? '').trim() || '/mcp'
  return `http://${shown}:${port}${p.startsWith('/') ? p : `/${p}`}`
}

const LISTEN_KEYS = ['host', 'port', 'path']

/**
 * Champs de l'adresse d'écoute : saisie gardée en brouillon (pour actualiser les liens pendant la frappe),
 * appliquée à la sortie du champ ou sur Entrée, annulée sur Échap.
 */
function useListenDraft(settings, apply) {
  const [draft, setDraft] = useState({})
  const value = (key) => draft[key] ?? String(settings[key] ?? '')
  const discard = (key) => setDraft(({ [key]: _, ...rest }) => rest)
  const commit = (key) => {
    if (!(key in draft)) return
    const raw = draft[key]
    if (raw === String(settings[key] ?? '')) return discard(key)
    const patch =
      key === 'host' ? { host: raw.trim() || '127.0.0.1' } : key === 'port' ? { port: Number(raw) } : { path: raw }
    // Brouillon gardé jusqu'à la réponse : ni retour visible à l'ancienne valeur, ni liens qui sautent.
    Promise.resolve(apply(patch)).finally(() => discard(key))
  }
  const inputProps = (key) => ({
    value: value(key),
    onChange: (e) => setDraft((d) => ({ ...d, [key]: e.target.value })),
    onBlur: () => commit(key),
    onKeyDown: (e) => {
      if (e.key === 'Enter') e.currentTarget.blur()
      if (e.key === 'Escape') discard(key)
    }
  })
  const listen = Object.fromEntries(LISTEN_KEYS.map((key) => [key, value(key)]))
  const edited = LISTEN_KEYS.some((key) => key in draft && draft[key] !== String(settings[key] ?? ''))
  return { inputProps, listen, edited }
}

/** Outils de gestion, d'administration et des flux (voir control.js du module MCP). */
const MANAGE_TOOLS = [
  'list_instances',
  'create_instance',
  'rename_instance',
  'remove_instance',
  'get_instance_config',
  'set_instance_config',
  'start_instance',
  'stop_instance',
  'export_config',
  'import_config'
]
const ADMIN_TOOLS = [
  'list_all_modules',
  'set_module_enabled',
  'get_update_status',
  'check_update',
  'download_update',
  'install_update'
]
const FLOW_TOOLS = [
  'list_flow_nodes',
  'get_flows',
  'set_flows',
  'deploy_flows',
  'stop_flows',
  'restart_flows',
  'trigger_flow_node',
  'get_flow_debug'
]

const newToken = () => crypto.randomUUID().replaceAll('-', '')

function CopyButton({ text }) {
  const { t } = useI18n()
  return (
    <Button variant="ghost" size="icon" title={t('ui.copy')} onClick={() => navigator.clipboard.writeText(text)}>
      <FontAwesomeIcon icon={faCopy} className="size-3.5" />
    </Button>
  )
}

/** Commande Claude Code et configuration JSON des autres clients IA. */
function ConnectCard({ url, token }) {
  const { t } = useI18n()
  const header = token ? ` --header "Authorization: Bearer ${token}"` : ''
  const snippets = [
    { label: t('settings.aiControl.claudeCode'), text: `claude mcp add --transport http sulfur ${url}${header}` },
    {
      label: t('settings.aiControl.jsonConfig'),
      text: JSON.stringify(
        {
          mcpServers: {
            sulfur: { type: 'http', url, ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}) }
          }
        },
        null,
        2
      )
    }
  ]
  return (
    <Card id="settings.aiControl.connect" title={t('settings.aiControl.connectTitle')}>
      <div className="flex flex-col gap-3">
        {snippets.map((s) => (
          <div key={s.label} className="flex flex-col gap-1.5">
            <span className="text-xs text-slate-400">{s.label}</span>
            <div className="flex items-start gap-2 rounded-md bg-ink-950 px-3 py-2">
              <pre className="min-w-0 flex-1 overflow-auto font-mono text-xs whitespace-pre-wrap text-sulfur-300 select-text">
                {s.text}
              </pre>
              <CopyButton text={s.text} />
            </div>
          </div>
        ))}
        <p className="text-xs text-slate-500">{t('settings.aiControl.connectHint')}</p>
      </div>
    </Card>
  )
}

/** Défauts injectés par l'IA, retirables un par un ou tous ensemble. */
function FaultsCard({ faults, clearFaults, run }) {
  const { t } = useI18n()
  return (
    <Card
      id="settings.aiControl.faults"
      title={t('settings.aiControl.faultsTitle', { count: faults.length })}
      actions={
        faults.length > 0 && (
          <Button size="sm" onClick={() => run(() => clearFaults())}>
            <FontAwesomeIcon icon={faBroom} className="size-3.5" /> {t('settings.aiControl.clearAll')}
          </Button>
        )
      }
    >
      {faults.length ? (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500">
            <tr>
              <th className="pb-2 font-medium">{t('settings.aiControl.fault')}</th>
              <th className="pb-2 font-medium">{t('settings.aiControl.module')}</th>
              <th className="pb-2 font-medium">{t('settings.aiControl.details')}</th>
              <th className="pb-2 font-medium">{t('settings.aiControl.until')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {faults.map((f) => (
              <tr key={f.id} className="border-t border-ink-800">
                <td className="py-1.5 font-mono text-slate-200">
                  {f.type} <span className="text-xs text-slate-500">{f.id}</span>
                </td>
                <td className="py-1.5 font-mono text-slate-300">{f.module}</td>
                <td className="py-1.5 font-mono text-xs break-all text-slate-400">
                  {[Object.keys(f.params ?? {}).length ? JSON.stringify(f.params) : '', f.points.join(', ')]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </td>
                <td className="py-1.5 text-slate-400 tabular-nums">
                  {f.until ? formatTime(f.until) : t('settings.aiControl.untilCleared')}
                </td>
                <td className="py-1.5 text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    title={t('settings.aiControl.clearFault')}
                    onClick={() => run(() => clearFaults(f.id))}
                  >
                    <FontAwesomeIcon icon={faXmark} className="size-3.5" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-slate-500">{t('settings.aiControl.noFault')}</p>
      )}
    </Card>
  )
}

/** Modules dont l'IA voit les points, et outils proposés. */
function ScopeCard({ preview, settings }) {
  const { t } = useI18n()
  const [modules, setModules] = useState([])
  const load = () =>
    preview().then(
      (p) => setModules(p.modules),
      () => setModules([])
    )
  useEffect(() => {
    preview().then(
      (p) => setModules(p.modules),
      () => setModules([])
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- liste lue à l'ouverture de l'onglet
  }, [])
  const tools = [
    'list_modules',
    'list_points',
    'read_points',
    ...(settings.allowWrite ? ['write_point'] : []),
    ...(settings.allowFaults ? ['list_faults', 'inject_fault', 'clear_faults'] : []),
    ...(settings.allowManage ? MANAGE_TOOLS : []),
    ...(settings.allowAdmin ? ADMIN_TOOLS : []),
    ...(settings.allowFlows ? FLOW_TOOLS : [])
  ]
  return (
    <Card
      id="settings.aiControl.scope"
      title={t('settings.aiControl.scopeTitle')}
      actions={
        <Button variant="ghost" size="icon" title={t('ui.refresh')} onClick={load}>
          <FontAwesomeIcon icon={faRotate} className="size-3.5" />
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {tools.map((name) => (
            <span key={name} className="rounded bg-ink-950 px-2 py-0.5 font-mono text-xs text-slate-300">
              {name}
            </span>
          ))}
        </div>
        {modules.length ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="pb-2 font-medium">{t('settings.aiControl.module')}</th>
                <th className="pb-2 font-medium">{t('settings.aiControl.faultTypes')}</th>
                <th className="pb-2 text-right font-medium">{t('settings.aiControl.points')}</th>
              </tr>
            </thead>
            <tbody>
              {modules.map((m) => (
                <tr key={m.id} className="border-t border-ink-800">
                  <td className="py-1.5 text-slate-200">
                    {m.name} <span className="font-mono text-xs text-slate-500">{m.id}</span>
                  </td>
                  <td className="py-1.5 font-mono text-xs text-slate-400">
                    {m.faultTypes.map((f) => f.type).join(', ') || '—'}
                  </td>
                  <td className="py-1.5 text-right text-slate-300 tabular-nums">{m.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-500">{t('settings.aiControl.noModule')}</p>
        )}
      </div>
    </Card>
  )
}

function LogCard({ logs, clearLogs }) {
  const { t } = useI18n()
  return (
    <Card
      id="settings.aiControl.log"
      title={t('settings.aiControl.log')}
      actions={
        <Button variant="ghost" size="icon" title={t('settings.aiControl.clearLog')} onClick={clearLogs}>
          <FontAwesomeIcon icon={faTrashCan} className="size-3.5" />
        </Button>
      }
    >
      {logs.length ? (
        <div className="max-h-80 group-data-resized/card:max-h-none overflow-auto font-mono text-xs">
          {logs
            .slice()
            .reverse()
            .map((l) => {
              const line = (
                <span className={`flex gap-3 py-0.5 ${LEVELS[l.level]}`}>
                  <span className="shrink-0 text-slate-500 tabular-nums">{formatTime(l.time)}</span>
                  <span className="break-all select-text">{l.message}</span>
                </span>
              )
              return l.detail ? (
                <details key={l.id}>
                  <summary className="cursor-pointer list-none">{line}</summary>
                  <pre className="my-1 max-h-64 overflow-auto rounded-md bg-ink-950 p-3 text-slate-200 select-text">
                    {JSON.stringify(l.detail, null, 2)}
                  </pre>
                </details>
              ) : (
                <div key={l.id}>{line}</div>
              )
            })}
        </div>
      ) : (
        <p className="text-sm text-slate-500">{t('settings.aiControl.emptyLog')}</p>
      )}
    </Card>
  )
}

/**
 * Pilotage de Sulfur par une IA : serveur MCP natif de l'application (service `ai-control`), ses
 * réglages, la configuration des clients IA, les défauts injectés et le journal.
 */
export default function AiControlTab() {
  const { t } = useI18n()
  const { state, logs, setSettings, clearFaults, clearLogs, preview } = useAiControl()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const apply = (patch) => run(() => setSettings(patch))
  const { inputProps, listen, edited } = useListenDraft(state?.settings ?? {}, apply)

  if (!state) return null
  const { settings, status, faults } = state
  const running = status.running
  // Liens : adresse en cours de saisie, sinon celle du serveur démarré, sinon celle des réglages.
  const url = edited ? previewUrl(listen) : (status.endpoint ?? previewUrl(settings))

  return (
    <>
      <Card
        id="settings.aiControl.server"
        title={t('settings.aiControl.title')}
        collapsible={false}
        actions={
          <StatusDot
            on={running}
            label={
              running
                ? t('settings.aiControl.running', { requests: status.requests, sessions: status.sessions.length })
                : t('settings.aiControl.stopped')
            }
          />
        }
      >
        <div className="flex flex-col divide-y divide-ink-800">
          <SettingRow label={t('settings.aiControl.enabled')} hint={t('settings.aiControl.enabledHint')}>
            <Switch
              label={t('settings.aiControl.enabled')}
              checked={!!settings.enabled}
              disabled={busy}
              onChange={(enabled) => apply({ enabled })}
            />
          </SettingRow>
          <SettingRow label={t('settings.aiControl.address')} hint={t('settings.aiControl.addressHint')}>
            <div className="flex items-center gap-2">
              <Input
                className="w-36 font-mono"
                aria-label={t('settings.aiControl.host')}
                title={t('settings.aiControl.host')}
                {...inputProps('host')}
              />
              <span className="text-slate-500">:</span>
              <Input
                className="w-20 font-mono"
                type="number"
                aria-label={t('settings.aiControl.port')}
                title={t('settings.aiControl.port')}
                {...inputProps('port')}
              />
              <Input
                className="w-24 font-mono"
                aria-label={t('settings.aiControl.path')}
                title={t('settings.aiControl.path')}
                {...inputProps('path')}
              />
            </div>
          </SettingRow>
          <SettingRow label={t('settings.aiControl.token')} hint={t('settings.aiControl.tokenHint')}>
            <div className="flex items-center gap-2">
              <CommitInput
                className="w-72 font-mono"
                aria-label={t('settings.aiControl.token')}
                placeholder={t('settings.aiControl.noToken')}
                value={settings.token}
                onCommit={(token) => apply({ token: token.trim() })}
              />
              <Button
                size="icon"
                title={t('settings.aiControl.generateToken')}
                onClick={() => apply({ token: newToken() })}
              >
                <FontAwesomeIcon icon={faKey} className="size-3.5" />
              </Button>
            </div>
          </SettingRow>
          <SettingRow label={t('settings.aiControl.allowWrite')} hint={t('settings.aiControl.allowWriteHint')}>
            <Switch
              label={t('settings.aiControl.allowWrite')}
              checked={!!settings.allowWrite}
              disabled={busy}
              onChange={(allowWrite) => apply({ allowWrite })}
            />
          </SettingRow>
          <SettingRow label={t('settings.aiControl.allowFaults')} hint={t('settings.aiControl.allowFaultsHint')}>
            <Switch
              label={t('settings.aiControl.allowFaults')}
              checked={!!settings.allowFaults}
              disabled={busy}
              onChange={(allowFaults) => apply({ allowFaults })}
            />
          </SettingRow>
          <SettingRow label={t('settings.aiControl.allowManage')} hint={t('settings.aiControl.allowManageHint')}>
            <Switch
              label={t('settings.aiControl.allowManage')}
              checked={!!settings.allowManage}
              disabled={busy}
              onChange={(allowManage) => apply({ allowManage })}
            />
          </SettingRow>
          <SettingRow label={t('settings.aiControl.allowAdmin')} hint={t('settings.aiControl.allowAdminHint')}>
            <Switch
              label={t('settings.aiControl.allowAdmin')}
              checked={!!settings.allowAdmin}
              disabled={busy}
              onChange={(allowAdmin) => apply({ allowAdmin })}
            />
          </SettingRow>
          <SettingRow label={t('settings.aiControl.allowFlows')} hint={t('settings.aiControl.allowFlowsHint')}>
            <Switch
              label={t('settings.aiControl.allowFlows')}
              checked={!!settings.allowFlows}
              disabled={busy}
              onChange={(allowFlows) => apply({ allowFlows })}
            />
          </SettingRow>
          <SettingRow label={t('settings.aiControl.allowFlowCode')} hint={t('settings.aiControl.allowFlowCodeHint')}>
            <Switch
              label={t('settings.aiControl.allowFlowCode')}
              checked={!!settings.allowFlows && !!settings.allowFlowCode}
              disabled={busy || !settings.allowFlows}
              onChange={(allowFlowCode) => apply({ allowFlowCode })}
            />
          </SettingRow>
        </div>
        {running && (
          <div className="mt-3 flex items-center gap-2 rounded-md bg-ink-950 px-3 py-2 font-mono text-sm text-sulfur-300">
            <span className="select-text">{status.endpoint}</span>
            <span className="ml-auto">
              <CopyButton text={status.endpoint} />
            </span>
          </div>
        )}
        <div className="mt-3 flex flex-col gap-2">
          <ErrorBanner error={error ?? state.error} onClose={() => setError(null)} />
          <p className="text-xs text-slate-500">{t('settings.aiControl.securityHint')}</p>
        </div>
      </Card>
      <ConnectCard url={url} token={settings.token} />
      {settings.allowFaults && <FaultsCard faults={faults} clearFaults={clearFaults} run={run} />}
      <ScopeCard preview={preview} settings={settings} />
      <LogCard logs={logs} clearLogs={clearLogs} />
    </>
  )
}
