import { useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faDesktop,
  faNetworkWired,
  faPlug,
  faPlugCircleBolt,
  faPlus,
  faTrashCan
} from '@fortawesome/free-solid-svg-icons'
import {
  Button,
  Card,
  Checkbox,
  ErrorBanner,
  Field,
  Input,
  StatusDot,
  usePersistentState
} from '@azerxim/sulfur-sdk/ui'
import { DEFAULT_API_ROOT, DEFAULT_REMOTE_PORT, DEFAULT_SETTINGS } from '../shared/constants'
import { connectionId, connectOptions, normalizeTargets } from '../shared/connections'
import { plcsimApi } from './api'
import { t } from '../shared/i18n'

/** Informations d'une connexion ouverte : PC distant, Runtime Manager, mode réseau, stockage. */
function ConnectionInfo({ conn }) {
  const info = conn.info ?? {}
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-xs">
      {conn.mode === 'remote' && (
        <>
          <dt className="text-slate-500">{t('plcsim.connection.remoteComputer')}</dt>
          <dd className="text-slate-300 select-text">
            {info.remote?.computerName || conn.host}{' '}
            <span className="font-mono text-slate-400">
              ({conn.ip}:{conn.port})
            </span>
            {info.remote?.version && (
              <span className="ml-2 text-slate-500">
                {t('plcsim.connection.remoteVersion', { version: info.remote.version })}
              </span>
            )}
          </dd>
        </>
      )}
      <dt className="text-slate-500">{t('plcsim.connection.runtime')}</dt>
      <dd className={info.runtimeAvailable ? 'text-emerald-300' : 'text-amber-300'}>
        {info.runtimeAvailable ? t('plcsim.connection.runtimeAvailable') : t('plcsim.connection.runtimeMissing')}
      </dd>
      <dt className="text-slate-500">{t('plcsim.connection.networkMode')}</dt>
      <dd className="text-slate-300">{t(`plcsim.networkModes.${info.networkMode}`, null, info.networkMode || '—')}</dd>
      <dt className="text-slate-500">{t('plcsim.connection.storage')}</dt>
      <dd className="font-mono break-all text-slate-400 select-text">{info.storagePath || '—'}</dd>
      <dt className="text-slate-500">{t('plcsim.connection.instanceCount')}</dt>
      <dd className="text-slate-300">{conn.instances}</dd>
    </dl>
  )
}

/**
 * Connexions à l'API Simulation Runtime : Runtime Manager de ce PC et de PC distants, ouverts
 * simultanément (les instances de tous apparaissent ensemble), chemin des DLL (obligatoire si
 * S7-PLCSIM Advanced n'est pas installé sur ce PC), connexion au démarrage par Runtime Manager.
 */
export default function ConnectionCard({ status }) {
  const [stored, setSettings] = usePersistentState('plcsim', 'settings', DEFAULT_SETTINGS)
  const settings = { ...DEFAULT_SETTINGS, ...stored }
  const targets = normalizeTargets(settings)
  const [busy, setBusy] = useState({})
  const [errors, setErrors] = useState({})
  const connections = status.connections ?? []
  const open = connections.filter((c) => c.connected)
  const info = status.info

  const setTargets = (update) =>
    setSettings((s) => ({ ...s, targets: update(normalizeTargets({ ...DEFAULT_SETTINGS, ...s })) }))
  const patch = (key, values) => setTargets((list) => list.map((x) => (x.key === key ? { ...x, ...values } : x)))
  const connOf = (target) => connections.find((c) => c.id === connectionId(target))

  async function run(key, action) {
    setBusy((b) => ({ ...b, [key]: true }))
    setErrors((e) => ({ ...e, [key]: null }))
    try {
      await action()
    } catch (err) {
      setErrors((e) => ({ ...e, [key]: err.message }))
    } finally {
      setBusy((b) => ({ ...b, [key]: false }))
    }
  }

  // Sans installation de PLCSIM Advanced, rien ne peut être chargé tant que les DLL ne sont pas indiquées.
  const needsDll = status.apiDetected === false && !settings.apiPath.trim()
  const connect = (target) => run(target.key, () => plcsimApi.connect(connectOptions(target, settings.apiPath)))
  const disconnect = (target, conn) => run(target.key, () => plcsimApi.disconnect(conn.id))
  const addRemote = () =>
    setTargets((list) => [
      ...list,
      {
        key: `remote-${Date.now().toString(36)}`,
        mode: 'remote',
        host: '',
        port: DEFAULT_REMOTE_PORT,
        autoConnect: false
      }
    ])
  const remove = (target, conn) =>
    run(target.key, async () => {
      // Échec de connexion encore affiché : il disparaît avec la cible.
      if (conn) await plcsimApi.disconnect(conn.id)
      setTargets((list) => list.filter((x) => x.key !== target.key))
    })

  return (
    <Card
      id="plcsim.connection"
      title={t('plcsim.connection.title')}
      className="shrink-0"
      actions={
        <StatusDot
          on={status.connected}
          label={
            status.connected
              ? t('plcsim.connection.openCount', { count: open.length, version: info?.apiVersion ?? '?' })
              : status.connecting
                ? t('plcsim.connection.loading')
                : t('ui.disconnected')
          }
        />
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('plcsim.connection.apiPath')}>
          <Input
            className="font-mono"
            value={settings.apiPath}
            placeholder={status.apiDetected === false ? '' : t('plcsim.connection.auto', { path: DEFAULT_API_ROOT })}
            disabled={status.connected || status.connecting}
            onChange={(e) => setSettings((s) => ({ ...s, apiPath: e.target.value }))}
          />
        </Field>
        {status.apiDetected === false && !status.connected && (
          <p className={`text-xs ${needsDll ? 'text-amber-300' : 'text-slate-500'}`}>
            {t('plcsim.connection.noApi', { path: DEFAULT_API_ROOT })}
          </p>
        )}

        <div className="flex flex-col divide-y divide-ink-800 rounded-md border border-ink-800">
          {targets.map((target) => {
            const conn = connOf(target)
            const connected = !!conn?.connected
            const working = !!busy[target.key] || !!conn?.connecting
            const remote = target.mode === 'remote'
            const error = errors[target.key] ?? (!connected ? conn?.error : null)
            const enter = (e) => e.key === 'Enter' && !connected && !working && !needsDll && connect(target)
            return (
              <div key={target.key} className="flex flex-col gap-2 p-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex h-9 items-center gap-2 text-sm text-slate-200">
                    <FontAwesomeIcon icon={remote ? faNetworkWired : faDesktop} className="size-4 text-slate-400" />
                    {!remote && t('plcsim.connection.modes.local')}
                  </div>
                  {remote && (
                    <>
                      <Field className="min-w-56 flex-1" label={t('plcsim.connection.remoteHost')}>
                        <Input
                          className="font-mono"
                          value={target.host}
                          placeholder="192.168.0.10"
                          disabled={connected || working}
                          onChange={(e) => patch(target.key, { host: e.target.value })}
                          onKeyDown={enter}
                        />
                      </Field>
                      <Field className="w-28" label={t('plcsim.connection.remotePort')}>
                        <Input
                          className="font-mono"
                          type="number"
                          min={1}
                          max={65535}
                          value={target.port}
                          disabled={connected || working}
                          onChange={(e) => patch(target.key, { port: e.target.value })}
                          onKeyDown={enter}
                        />
                      </Field>
                    </>
                  )}
                  <div className={`flex h-9 items-center gap-3 ${remote ? '' : 'ml-auto'}`}>
                    <StatusDot
                      on={connected}
                      label={
                        connected
                          ? t('ui.connected')
                          : working
                            ? t('ui.connecting')
                            : conn?.error
                              ? t('plcsim.connection.failed')
                              : t('ui.disconnected')
                      }
                    />
                    <Checkbox
                      label={t('plcsim.connection.autoConnectShort')}
                      title={t('plcsim.connection.autoConnect')}
                      checked={target.autoConnect}
                      onChange={(e) => patch(target.key, { autoConnect: e.target.checked })}
                    />
                    {connected ? (
                      <Button variant="danger" disabled={working} onClick={() => disconnect(target, conn)}>
                        <FontAwesomeIcon icon={faPlug} className="size-4" /> {t('ui.disconnect')}
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        disabled={working || needsDll || (remote && !target.host.trim())}
                        onClick={() => connect(target)}
                      >
                        <FontAwesomeIcon icon={faPlugCircleBolt} className="size-4" />{' '}
                        {working ? t('ui.connecting') : t('ui.connect')}
                      </Button>
                    )}
                    {remote && (
                      <Button
                        variant="ghost"
                        size="icon"
                        title={t('plcsim.connection.removeRemote')}
                        disabled={connected || working}
                        onClick={() => remove(target, conn)}
                      >
                        <FontAwesomeIcon icon={faTrashCan} className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
                {connected && conn.info && <ConnectionInfo conn={conn} />}
                {error && (
                  <ErrorBanner error={error} onClose={() => setErrors((e) => ({ ...e, [target.key]: null }))} />
                )}
              </div>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={addRemote}>
            <FontAwesomeIcon icon={faPlus} className="size-3.5" /> {t('plcsim.connection.addRemote')}
          </Button>
          {targets.some((x) => x.mode === 'remote') && (
            <p className="flex-1 text-xs text-slate-500">
              {t('plcsim.connection.remoteHint', { port: DEFAULT_REMOTE_PORT })}
            </p>
          )}
        </div>

        {status.connected && info ? (
          <p className="text-xs text-slate-500">
            {t('plcsim.connection.dll')} :{' '}
            <span className="font-mono break-all text-slate-400 select-text">
              {info.dll} ({info.bits} bits)
            </span>
          </p>
        ) : (
          <p className="text-xs text-slate-500">{t('plcsim.connection.hint')}</p>
        )}
        {open.some((c) => c.mode === 'local' && c.info?.networkMode === 'Softbus') && (
          <p className="text-xs text-slate-500">{t('plcsim.connection.softbusHint')}</p>
        )}
      </div>
    </Card>
  )
}
