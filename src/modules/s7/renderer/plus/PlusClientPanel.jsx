import { useCallback, useEffect, useMemo, useState } from 'react'
import { instanceSection } from '@azerxim/sulfur-sdk'
import {
  faArrowsRotate,
  faBookOpen,
  faCircleStop,
  faEye,
  faPaperPlane,
  faPlug,
  faPlugCircleBolt,
  faPowerOff,
  faShieldHalved,
  faXmark
} from '@fortawesome/free-solid-svg-icons'
import {
  Button,
  Card,
  CommitInput,
  ErrorBanner,
  Field,
  Icon,
  Input,
  Select,
  StatusDot,
  usePersistentState
} from '@azerxim/sulfur-sdk/ui'
import {
  CONNECTION_KINDS,
  DEFAULT_CLIENT_CONFIG,
  DEFAULT_CLIENT_REQUEST,
  PROTECTION_BY_LEVEL
} from '../../shared/plus/constants'
import { s7Api } from '../api'
import { formatTime, formatValue } from './format.js'
import { Columns, ConfirmButton, CpuBadge, Thumbprint } from './components.jsx'
import TagBrowser from './TagBrowser.jsx'
import { t } from '../../shared/i18n'

/** Le mot de passe de la CPU n'est jamais enregistré. */
const withoutPassword = (config) => ({ ...config, password: '' })

/**
 * Client S7 en S7CommPlus (TLS 1.3, accès symbolique) : `status` est l'état du client S7CommPlus de
 * l'instance ; réglages en sections `plusClient:<id>` et `plusClientRequest:<id>`.
 */
export default function PlusClientPanel({ instance, status }) {
  const cli = useMemo(() => s7Api.client(instance.id).plus, [instance.id])
  const [config, setConfig] = usePersistentState(
    's7',
    instanceSection('plusClient', instance.id),
    DEFAULT_CLIENT_CONFIG,
    {
      persist: withoutPassword
    }
  )
  const [op, setOp] = usePersistentState(
    's7',
    instanceSection('plusClientRequest', instance.id),
    DEFAULT_CLIENT_REQUEST
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [writeValue, setWriteValue] = useState('')
  const [label, setLabel] = useState('')
  const [live, setLive] = useState({})
  const connected = status.connected
  const onError = useCallback((message) => setError(message), [])

  useEffect(() => cli.onData((d) => setLive((l) => ({ ...l, [d.id]: d }))), [cli])
  useEffect(() => {
    if (!connected) setLive({})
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

  const update = (patch) => setConfig((c) => ({ ...c, ...patch }))
  const connect = () => run(() => cli.connect(config))

  const read = () => run(async () => setResult({ ...(await cli.readValue(op.symbol)), time: new Date().toISOString() }))

  const write = () =>
    run(async () => {
      await cli.writeValue(op.symbol, writeValue)
      setResult({ ...(await cli.readValue(op.symbol)), time: new Date().toISOString() })
    })

  const watch = () =>
    run(async () => {
      await cli.addWatch({ symbol: op.symbol, label: label.trim() })
      setLabel('')
    })

  const tls = status.tls
  const identity = status.identity
  const level = PROTECTION_BY_LEVEL[status.accessLevel]

  return (
    <div className="-mr-2 flex min-h-0 flex-1 flex-col gap-4 overflow-auto pr-2">
      <Card
        id={`s7plus.client.connection`}
        title={t('ui.connection')}
        className="shrink-0"
        actions={
          <StatusDot
            on={connected}
            label={
              connected
                ? t('s7.plus.client.connectedTo', { endpoint: status.endpoint, session: status.session })
                : t('ui.disconnected')
            }
          />
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-[2fr_1fr_1.2fr_1fr_auto] items-end gap-3">
            <Field label={t('s7.plus.client.host')}>
              <Input
                className="font-mono"
                value={config.host}
                disabled={connected || busy}
                onChange={(e) => update({ host: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && !connected && connect()}
              />
            </Field>
            <Field label={t('s7.plus.server.port')}>
              <Input
                type="number"
                value={config.port}
                disabled={connected || busy}
                onChange={(e) => update({ port: Number(e.target.value) })}
              />
            </Field>
            <Field label={t('s7.plus.client.connection')}>
              <Select
                value={config.connection}
                disabled={connected || busy}
                onChange={(e) => update({ connection: e.target.value })}
              >
                {CONNECTION_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`s7.plus.client.connections.${kind}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('s7.plus.client.timeout')}>
              <Input
                type="number"
                value={config.timeout}
                disabled={connected || busy}
                onChange={(e) => update({ timeout: Number(e.target.value) })}
              />
            </Field>
            {connected ? (
              <Button variant="danger" disabled={busy} onClick={() => run(cli.disconnect)}>
                <Icon icon={faPlug} className="size-4" /> {t('ui.disconnect')}
              </Button>
            ) : (
              <Button variant="primary" disabled={busy || !config.host} onClick={connect}>
                <Icon icon={faPlugCircleBolt} className="size-4" /> {busy ? t('ui.connecting') : t('ui.connect')}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-[1fr_1fr_2fr] items-end gap-3">
            <Field label={t('s7.plus.client.username')}>
              <Input
                value={config.username}
                placeholder={t('s7.plus.client.usernameHint')}
                disabled={connected || busy}
                onChange={(e) => update({ username: e.target.value })}
              />
            </Field>
            <Field label={t('s7.plus.protection.password')}>
              <Input
                type="password"
                value={config.password}
                placeholder={t('s7.plus.client.passwordHint')}
                disabled={connected || busy}
                onChange={(e) => update({ password: e.target.value })}
              />
            </Field>
            <Field label={t('s7.plus.client.thumbprint')}>
              <Input
                className="font-mono text-xs"
                value={config.thumbprint}
                placeholder={t('s7.plus.client.thumbprintHint')}
                disabled={connected || busy}
                onChange={(e) => update({ thumbprint: e.target.value })}
              />
            </Field>
          </div>

          {connected ? (
            <table className="w-full text-sm">
              <tbody>
                <tr className="border-t border-ink-800 first:border-t-0">
                  <td className="w-48 py-1.5 pr-3 text-slate-400">{t('s7.plus.client.cpu')}</td>
                  <td className="py-1.5 font-mono text-[13px] text-sulfur-300 select-text">
                    {identity?.orderCode ?? '—'} {identity?.firmware ?? ''}
                  </td>
                </tr>
                <tr className="border-t border-ink-800">
                  <td className="py-1.5 pr-3 text-slate-400">{t('s7.plus.client.security')}</td>
                  <td className="py-1.5 text-[13px] text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Icon icon={faShieldHalved} className="size-3.5 text-emerald-400" />
                      <span className="font-mono">
                        {tls?.protocol} {tls?.cipher}
                      </span>
                      {tls?.subject ? <span className="text-slate-500">· {tls.subject}</span> : null}
                    </span>
                  </td>
                </tr>
                <tr className="border-t border-ink-800">
                  <td className="py-1.5 pr-3 text-slate-400">{t('s7.plus.client.certificate')}</td>
                  <td className="py-1.5">
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <Thumbprint value={tls?.thumbprint} />
                      {!config.thumbprint && tls?.thumbprint && (
                        <Button size="sm" variant="ghost" onClick={() => update({ thumbprint: tls.thumbprint })}>
                          {t('s7.plus.client.pin')}
                        </Button>
                      )}
                    </span>
                  </td>
                </tr>
                <tr className="border-t border-ink-800">
                  <td className="py-1.5 pr-3 text-slate-400">{t('s7.plus.protection.access')}</td>
                  <td className="py-1.5 text-[13px] text-slate-300">
                    {level ? t(`s7.plus.protection.levels.${level}`) : '—'}
                    {status.legitimated ? ` · ${t('s7.plus.client.legitimated')}` : ''}
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-slate-500">{t('s7.plus.client.hint')}</p>
          )}
          <ErrorBanner error={error} onClose={() => setError(null)} />
        </div>
      </Card>

      <Card
        id={`s7plus.client.cpu`}
        title={t('s7.plus.client.cpuState')}
        className="shrink-0"
        actions={<CpuBadge state={connected ? status.cpuState : null} />}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={!connected || busy} onClick={() => run(cli.cpuState)}>
            <Icon icon={faArrowsRotate} className="size-3.5" /> {t('s7.plus.client.readState')}
          </Button>
          <ConfirmButton
            size="sm"
            disabled={!connected || busy || status.cpuState === 'run'}
            confirmLabel={t('s7.plus.client.confirmRun')}
            onConfirm={() => run(() => cli.setCpuState('run'))}
          >
            <Icon icon={faPowerOff} className="size-3.5" /> RUN
          </ConfirmButton>
          <ConfirmButton
            size="sm"
            disabled={!connected || busy || status.cpuState === 'stop'}
            confirmLabel={t('s7.plus.client.confirmStop')}
            onConfirm={() => run(() => cli.setCpuState('stop'))}
          >
            <Icon icon={faCircleStop} className="size-3.5" /> STOP
          </ConfirmButton>
          <span className="text-xs text-slate-500">{t('s7.plus.client.cpuHint')}</span>
        </div>
      </Card>

      <Columns id={`s7plus.client.split`} sizes={[1, 1.3]} className="shrink-0">
        <Card id={`s7plus.client.browser`} title={t('s7.plus.browser.title')}>
          <TagBrowser
            api={cli}
            connected={connected}
            selected={op.symbol}
            onSelect={(symbol) => setOp((o) => ({ ...o, symbol }))}
            onError={onError}
          />
        </Card>

        <Card id={`s7plus.client.access`} title={t('s7.plus.client.access')}>
          <div className="flex flex-col gap-3">
            <Field label={t('s7.plus.client.symbol')}>
              <Input
                className="font-mono"
                value={op.symbol}
                placeholder='"Data_block_1".Variable'
                onChange={(e) => setOp((o) => ({ ...o, symbol: e.target.value }))}
                onKeyDown={(e) => e.key === 'Enter' && connected && read()}
              />
            </Field>
            <p className="-mt-1 text-xs text-slate-500">{t('s7.plus.client.symbolHint')}</p>
            <div className="flex items-end gap-2">
              <Button disabled={!connected || busy || !op.symbol} onClick={read}>
                <Icon icon={faBookOpen} className="size-4" /> {t('ui.read')}
              </Button>
              <Field label={t('ui.value')} className="flex-1">
                <Input
                  className="font-mono"
                  value={writeValue}
                  onChange={(e) => setWriteValue(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && connected && write()}
                />
              </Field>
              <Button disabled={!connected || busy || !op.symbol} onClick={write}>
                <Icon icon={faPaperPlane} className="size-4" /> {t('ui.write')}
              </Button>
            </div>
            {result && (
              <div className="rounded-md border border-ink-700 bg-ink-950 p-3">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono">
                    {result.symbol} · {result.dataType ?? t('s7.plus.client.rawValue')}
                  </span>
                  <span>{formatTime(result.time)}</span>
                </div>
                <div className="mt-1 font-mono text-lg break-all text-sulfur-300 select-text">
                  {formatValue(result.value)}
                </div>
                {result.access && result.access !== result.symbol && (
                  <div className="mt-1 font-mono text-[11px] text-slate-500 select-text">
                    {t('s7.plus.client.accessString', { access: result.access })}
                  </div>
                )}
              </div>
            )}
            <div className="flex items-end gap-2 border-t border-ink-800 pt-3">
              <Field label={t('s7.plus.client.label')} className="flex-1">
                <Input value={label} onChange={(e) => setLabel(e.target.value)} />
              </Field>
              <Button disabled={busy || !op.symbol} onClick={watch}>
                <Icon icon={faEye} className="size-4" /> {t('s7.plus.client.watch')}
              </Button>
            </div>
          </div>
        </Card>
      </Columns>

      <Card
        id={`s7plus.client.watches`}
        title={t('ui.monitoring', { count: status.watches.length })}
        className="shrink-0"
        actions={
          <div className="flex items-center gap-2 text-xs text-slate-400">
            {t('s7.plus.client.pollInterval')}
            <CommitInput
              type="number"
              className="w-24"
              value={status.pollInterval}
              onCommit={(ms) => run(() => cli.setPollInterval(Number(ms)))}
            />
          </div>
        }
      >
        {status.watches.length ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="pb-2 font-medium">{t('s7.plus.client.symbol')}</th>
                <th className="pb-2 font-medium">{t('ui.type')}</th>
                <th className="pb-2 font-medium">{t('ui.value')}</th>
                <th className="pb-2 font-medium">{t('ui.timestamp')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {status.watches.map((w) => {
                const d = live[w.id]
                return (
                  <tr key={w.id} className="border-t border-ink-800">
                    <td className="py-1.5 pr-2">
                      {w.label && <div className="text-[13px] text-slate-200">{w.label}</div>}
                      <div className="font-mono text-xs text-slate-400">{w.symbol}</div>
                    </td>
                    <td className="py-1.5 pr-2 font-mono text-xs text-slate-400">{w.dataType ?? '—'}</td>
                    <td className="py-1.5 pr-2 font-mono text-[13px]">
                      {d?.error ? (
                        <span className="text-red-300">{d.error}</span>
                      ) : (
                        <span className="text-sulfur-300">{formatValue(d?.value)}</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-2 font-mono text-xs text-slate-500">{formatTime(d?.time)}</td>
                    <td className="py-1.5 text-right">
                      <Button variant="ghost" size="icon" title={t('ui.remove2')} onClick={() => cli.removeWatch(w.id)}>
                        <Icon icon={faXmark} className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-500">{t('s7.plus.client.noWatch')}</p>
        )}
      </Card>
    </div>
  )
}
