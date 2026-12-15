import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faMagnifyingGlass, faStop } from '@fortawesome/free-solid-svg-icons'
import { Button, Card, ErrorBanner, Field, Input, usePersistentState } from '@azerxim/sulfur-sdk/ui'
import { PRIVATE_NETWORKS } from '@azerxim/sulfur-sdk'
import { DEFAULT_SCAN, MAX_HOSTS } from '../shared/constants'
import { explorerApi } from './api'
import { t } from '../shared/i18n'
import ResultsCard from './ResultsCard'
import ServicesCard from './ServicesCard'
import SubnetCard from './SubnetCard'

/** Délai avant de vérifier la saisie (frappe au clavier). */
const CHECK_DELAY = 400

const IDLE = { running: false, stopping: false, progress: null, error: null, devices: [] }

export default function ExplorerView({ onNavigate }) {
  const [config, setConfig] = usePersistentState('explorer', 'scan', DEFAULT_SCAN)
  const [networks, setNetworks] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [status, setStatus] = useState(IDLE)
  const [startError, setStartError] = useState(null)

  useEffect(() => {
    explorerApi
      .networks()
      .then(setNetworks)
      .catch(() => setNetworks({ local: [] }))
  }, [])

  // État de la recherche : tenu par le process principal (résultats conservés entre deux visites).
  useEffect(() => {
    let current = true
    explorerApi
      .status()
      .then((s) => current && setStatus(s))
      .catch(() => {})
    const off = explorerApi.onStatus(setStatus)
    return () => {
      current = false
      off?.()
    }
  }, [])

  // Vérification de la saisie par le process principal (seul juge des réseaux autorisés).
  useEffect(() => {
    if (!config.targets.trim()) {
      setResult(null)
      setError(null)
      return undefined
    }
    let current = true
    const timer = setTimeout(
      () =>
        explorerApi
          .checkTargets(config.targets)
          .then((checked) => {
            if (!current) return
            setResult(checked)
            setError(null)
          })
          .catch((err) => {
            if (!current) return
            setResult(null)
            setError(err.message)
          }),
      CHECK_DELAY
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [config.targets])

  const start = () => {
    setStartError(null)
    explorerApi
      .start(config)
      .then(setStatus)
      .catch((err) => setStartError(err.message))
  }
  const stop = () =>
    explorerApi
      .stop()
      .then(setStatus)
      .catch((err) => setStartError(err.message))
  const clear = () =>
    explorerApi
      .clear()
      .then(setStatus)
      .catch((err) => setStartError(err.message))

  const local = networks?.local ?? []
  const running = status.running

  return (
    <div className="flex h-full flex-col gap-3 overflow-auto p-4">
      <Card id="explorer.targets" title={t('explorer.targets.title')} className="shrink-0">
        <div className="flex flex-col gap-3">
          <div className="flex items-end gap-2">
            <Field label={t('explorer.targets.label')} className="flex-1">
              <Input
                className="font-mono"
                value={config.targets}
                placeholder="192.168.1.0/24"
                disabled={running}
                onChange={(e) => setConfig((c) => ({ ...c, targets: e.target.value }))}
                onKeyDown={(e) => e.key === 'Enter' && !running && result && start()}
              />
            </Field>
            {running ? (
              <Button variant="danger" onClick={stop} disabled={status.stopping}>
                <FontAwesomeIcon icon={faStop} className="size-3.5" />
                {t('explorer.scan.stop')}
              </Button>
            ) : (
              <Button variant="primary" onClick={start} disabled={!result}>
                <FontAwesomeIcon icon={faMagnifyingGlass} className="size-3.5" />
                {t('explorer.scan.start')}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">{t('explorer.targets.local')}</span>
            {networks && !local.length && (
              <span className="text-xs text-slate-600">{t('explorer.targets.noLocal')}</span>
            )}
            {local.map((n) => (
              <Button
                key={`${n.interface}-${n.cidr}`}
                size="sm"
                title={n.address}
                disabled={running}
                onClick={() => setConfig((c) => ({ ...c, targets: n.cidr }))}
              >
                <span className="text-slate-400">{n.interface}</span>
                <span className="font-mono">{n.cidr}</span>
              </Button>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            {t('explorer.targets.hint', { networks: PRIVATE_NETWORKS.map((n) => n.cidr).join(', '), max: MAX_HOSTS })}
          </p>
          {result && !error && (
            <p className="text-xs text-slate-400">
              {result.count > 1
                ? t('explorer.targets.count', { count: result.count, first: result.first, last: result.last })
                : t('explorer.targets.single', { address: result.first })}
            </p>
          )}
          <ErrorBanner error={error ?? startError} />
        </div>
      </Card>

      <ServicesCard config={config} setConfig={setConfig} disabled={running} />

      <SubnetCard disabled={running} onUseTarget={(cidr) => setConfig((c) => ({ ...c, targets: cidr }))} />

      <ResultsCard status={status} onClear={clear} onNavigate={onNavigate} />
    </div>
  )
}
