import { useEffect, useMemo, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faBook,
  faComment,
  faLink,
  faLinkSlash,
  faPaperPlane,
  faRotate,
  faTrashCan,
  faWrench
} from '@fortawesome/free-solid-svg-icons'
import {
  Button,
  Card,
  ErrorBanner,
  Field,
  Input,
  Select,
  StatusDot,
  Tabs,
  usePersistentState
} from '@azerxim/sulfur-sdk/ui'
import { formatTime, instanceSection } from '@azerxim/sulfur-sdk'
import { DEFAULT_CLIENT_CONFIG } from '../shared/constants'
import { mcpApi } from './api'
import { JsonBlock, textareaClass } from './parts'
import { t } from '../shared/i18n'

/** Arguments d'exemple tirés d'un schéma JSON (propriétés de premier niveau). */
function sampleArguments(schema) {
  const sample = { string: '', number: 0, integer: 0, boolean: false, array: [], object: {} }
  const props = schema?.properties ?? {}
  return JSON.stringify(
    Object.fromEntries(Object.entries(props).map(([k, p]) => [k, sample[p?.type] ?? null])),
    null,
    2
  )
}

/** Formulaire d'appel : choix de l'élément, arguments JSON, résultat. */
/** Arguments d'exemple d'un outil ou d'un prompt. */
function initialArguments(tab, item) {
  if (tab === 'tools') return sampleArguments(item?.inputSchema)
  if (tab === 'prompts')
    return JSON.stringify(Object.fromEntries((item?.arguments ?? []).map((a) => [a.name, ''])), null, 2)
  return '{}'
}

/** Explorateur des outils, ressources et prompts d'un serveur connecté (pi : callTool, readResource, getPrompt). */
export function Explorer({ api, status, run }) {
  const lists = { tools: status.tools ?? [], resources: status.resources ?? [], prompts: status.prompts ?? [] }
  const [tab, setTab] = useState('tools')
  const [selected, setSelected] = useState('')
  const [args, setArgs] = useState(() => initialArguments('tools', lists.tools[0]))
  const [result, setResult] = useState(null)
  const items = lists[tab]
  const keyOf = (item, forTab = tab) => (forTab === 'resources' ? item.uri : item.name)
  const current = items.find((i) => keyOf(i) === selected) ?? items[0]

  const select = (item, forTab = tab) => {
    setSelected(item ? keyOf(item, forTab) : '')
    setResult(null)
    setArgs(initialArguments(forTab, item))
  }
  const changeTab = (next) => {
    setTab(next)
    select(lists[next][0], next)
  }

  const execute = () =>
    run(async () => {
      setResult(null)
      let parsed = {}
      if (tab !== 'resources') {
        try {
          parsed = JSON.parse(args || '{}')
        } catch (err) {
          throw new Error(t('mcp.client.invalidArgs', { message: err.message }), { cause: err })
        }
      }
      const key = keyOf(current)
      const value =
        tab === 'tools'
          ? await api.callTool(key, parsed)
          : tab === 'resources'
            ? await api.readResource(key)
            : await api.getPrompt(key, parsed)
      setResult(value)
    })

  const tabs = [
    { id: 'tools', label: t('mcp.catalog.tools', { count: status.tools?.length ?? 0 }), icon: faWrench },
    { id: 'resources', label: t('mcp.catalog.resources', { count: status.resources?.length ?? 0 }), icon: faBook },
    { id: 'prompts', label: t('mcp.catalog.prompts', { count: status.prompts?.length ?? 0 }), icon: faComment }
  ]
  return (
    <Card id="mcp.client.explorer" title={t('mcp.client.explorer')} className="shrink-0">
      <div className="flex flex-col gap-3">
        <Tabs tabs={tabs} value={tab} onChange={changeTab} />
        {items.length ? (
          <>
            <Field label={t(`mcp.client.select.${tab}`)}>
              <Select
                className="font-mono"
                value={keyOf(current)}
                onChange={(e) => select(items.find((i) => keyOf(i) === e.target.value))}
              >
                {items.map((i) => (
                  <option key={keyOf(i)} value={keyOf(i)}>
                    {keyOf(i)}
                  </option>
                ))}
              </Select>
            </Field>
            {current?.description && <p className="text-sm text-slate-400">{current.description}</p>}
            {tab !== 'resources' && (
              <Field label={t('mcp.client.arguments')}>
                <textarea rows={5} className={textareaClass} value={args} onChange={(e) => setArgs(e.target.value)} />
              </Field>
            )}
            <div>
              <Button variant="primary" onClick={execute}>
                <FontAwesomeIcon icon={faPaperPlane} className="size-4" /> {t(`mcp.client.execute.${tab}`)}
              </Button>
            </div>
            {result && (
              <div className="flex flex-col gap-1.5">
                <span className={`text-xs ${result.isError ? 'text-red-300' : 'text-slate-400'}`}>
                  {result.isError ? t('mcp.client.toolError') : t('mcp.client.result')}
                </span>
                <JsonBlock value={result} className="max-h-80" />
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-500">{t('mcp.client.nothing')}</p>
        )}
      </div>
    </Card>
  )
}

/** Historique des échanges JSON-RPC (pi : history, onExchange, clearHistory). */
export function HistoryCard({ api }) {
  const [history, setHistory] = useState([])
  useEffect(() => {
    api.history().then(setHistory)
    return api.onExchange((entry) => setHistory((h) => [...h, entry].slice(-200)))
  }, [api])
  return (
    <Card
      id="mcp.client.history"
      title={t('mcp.client.history', { count: history.length })}
      className="min-h-48 shrink-0"
      actions={
        <Button
          variant="ghost"
          size="icon"
          title={t('mcp.client.clearHistory')}
          onClick={() => api.clearHistory().then(setHistory)}
        >
          <FontAwesomeIcon icon={faTrashCan} className="size-3.5" />
        </Button>
      }
    >
      {history.length ? (
        <div className="max-h-96 group-data-resized/card:max-h-none overflow-auto font-mono text-xs">
          {history
            .slice()
            .reverse()
            .map((e) => (
              <details key={e.id}>
                <summary className="flex cursor-pointer list-none gap-3 py-0.5">
                  <span className="shrink-0 text-slate-500 tabular-nums">{formatTime(e.time)}</span>
                  <span className="text-slate-200">{e.method}</span>
                  {e.error ? (
                    <span className="break-all text-red-300">{e.error}</span>
                  ) : (
                    <span className="text-slate-500">{e.ms !== undefined ? `${e.ms} ms` : `HTTP ${e.status}`}</span>
                  )}
                </summary>
                <JsonBlock value={{ request: e.request, response: e.response }} className="my-1 max-h-64" />
              </details>
            ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500">{t('mcp.client.noHistory')}</p>
      )}
    </Card>
  )
}

export default function ClientPanel({ instance, status, localServers }) {
  const api = useMemo(() => mcpApi.client(instance.id), [instance.id])
  const [config, setConfig] = usePersistentState('mcp', instanceSection('client', instance.id), DEFAULT_CLIENT_CONFIG)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const connected = status.connected
  const update = (patch) => setConfig((c) => ({ ...c, ...patch }))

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

  return (
    <div className="-mr-2 flex min-h-0 flex-1 flex-col gap-4 overflow-auto pr-2">
      <Card
        id="mcp.client.config"
        title={t('mcp.client.title')}
        className="shrink-0"
        actions={
          <>
            <StatusDot
              on={connected}
              label={
                connected
                  ? t('mcp.client.connectedTo', {
                      server: status.serverInfo?.name ?? '?',
                      version: status.protocolVersion
                    })
                  : t('ui.disconnected')
              }
            />
            {connected ? (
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
                <Button variant="danger" size="sm" disabled={busy} onClick={() => run(api.disconnect)}>
                  <FontAwesomeIcon icon={faLinkSlash} className="size-3.5" /> {t('ui.disconnect')}
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                size="sm"
                disabled={busy || !config.url}
                onClick={() => run(() => api.connect(config))}
              >
                <FontAwesomeIcon icon={faLink} className="size-3.5" /> {busy ? t('ui.connecting') : t('ui.connect')}
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-[3fr_2fr_1fr] items-end gap-3">
            <Field label={t('mcp.client.url')}>
              <div className="flex gap-2">
                <Input
                  className="min-w-0 flex-1 font-mono"
                  value={config.url}
                  disabled={connected}
                  onChange={(e) => update({ url: e.target.value })}
                />
                {/* Largeur fixée par l'enveloppe : la liste a w-full (inputClass), qu'une classe w-* ne remplace pas
                    à coup sûr, et prenait sinon presque toute la ligne. */}
                {localServers.length > 0 && (
                  <div className="w-44 shrink-0">
                    <Select
                      value=""
                      disabled={connected}
                      title={t('mcp.client.localHint')}
                      onChange={(e) => e.target.value && update({ url: e.target.value })}
                    >
                      <option value="">{t('mcp.client.local')}</option>
                      {localServers.map((s) => (
                        <option key={s.instance} value={s.endpoint}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
            </Field>
            <Field label={t('mcp.endpoint.token')}>
              <Input
                className="font-mono"
                value={config.token}
                disabled={connected}
                placeholder={t('mcp.endpoint.noToken')}
                onChange={(e) => update({ token: e.target.value })}
              />
            </Field>
            <Field label={t('mcp.client.timeout')}>
              <Input
                type="number"
                min={100}
                value={config.timeout}
                disabled={connected}
                onChange={(e) => update({ timeout: Number(e.target.value) })}
              />
            </Field>
          </div>
          {connected && status.instructions && (
            <p className="rounded-md bg-ink-950 px-3 py-2 text-xs text-slate-400 select-text">{status.instructions}</p>
          )}
          <ErrorBanner error={error} onClose={() => setError(null)} />
        </div>
      </Card>

      {connected && <Explorer api={api} status={status} run={run} />}
      <HistoryCard api={api} />
    </div>
  )
}
