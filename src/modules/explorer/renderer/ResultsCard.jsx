import { Fragment, useMemo, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faArrowUpRightFromSquare,
  faChevronDown,
  faChevronRight,
  faFileCsv,
  faFileCode,
  faLock,
  faSpinner,
  faTrash
} from '@fortawesome/free-solid-svg-icons'
import { Button, Card, ErrorBanner, Input } from '@azerxim/sulfur-sdk/ui'
import { OPEN_IN } from '../shared/constants'
import { t } from '../shared/i18n'
import { openIn } from './api'
import {
  deviceSummary,
  download,
  identityFields,
  searchText,
  serviceLabel,
  serviceOf,
  summarize,
  toCsv
} from './describe'

/** Couleur des étiquettes de service, par groupe (teintes redéfinies par le thème clair). */
const GROUP_STYLES = {
  automation: 'border-sulfur-400/40 bg-sulfur-400/10 text-sulfur-200',
  it: 'border-sky-400/40 bg-sky-400/10 text-sky-300',
  remote: 'border-slate-500/40 bg-slate-500/10 text-slate-300'
}

function ServiceChip({ service }) {
  const group = serviceOf(service.id)?.group
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-px font-mono text-[11px] whitespace-nowrap ${GROUP_STYLES[group] ?? ''}`}
      title={service.error ?? summarize(service)}
    >
      {service.tls && <FontAwesomeIcon icon={faLock} className="size-2.5" />}
      {serviceLabel(service)}
      {service.pending && <FontAwesomeIcon icon={faSpinner} spin className="size-2.5" />}
    </span>
  )
}

/** Barre de progression et phase de la recherche. */
function Progress({ status }) {
  const p = status.progress
  if (!p) return null
  const percent = p.total ? Math.min(100, Math.round((p.done / p.total) * 100)) : 100
  const seconds = Math.round(((p.finishedAt ?? Date.now()) - p.startedAt) / 1000)
  let text
  if (status.running) {
    text = status.stopping
      ? t('explorer.progress.stopping')
      : p.phase === 'ports'
        ? t('explorer.progress.ports', { done: p.done, total: p.total, percent })
        : t(`explorer.progress.${p.phase}`, { count: p.identifying })
  } else {
    text = t(p.stopped ? 'explorer.progress.stopped' : 'explorer.progress.done', {
      hosts: p.hosts,
      found: status.devices.length,
      seconds
    })
  }
  return (
    <div className="flex flex-col gap-1.5">
      {status.running && (
        <div className="h-1.5 overflow-hidden rounded-full bg-ink-800">
          <div className="h-full bg-sulfur-400 transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      )}
      <p className="text-xs text-slate-400">{text}</p>
    </div>
  )
}

/** Détails d'un équipement : identification de chaque service et ouverture dans son module. */
function DeviceDetails({ device, onNavigate, onError }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-3 py-2">
      {device.services.map((service) => {
        const fields = identityFields(service.identity)
        return (
          <div key={`${service.id}-${service.port}`} className="rounded-md border border-ink-800 bg-ink-950/40 p-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <ServiceChip service={service} />
              {OPEN_IN[service.id] && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => openIn(device, service, onNavigate).catch((err) => onError(err.message))}
                >
                  <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="size-3" />
                  {t('explorer.results.openIn', { module: t(`explorer.modules.${service.id}`) })}
                </Button>
              )}
            </div>
            {service.pending ? (
              <p className="text-xs text-slate-500">{t('explorer.results.identifying')}</p>
            ) : fields.length ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                {fields.map(([label, value]) => (
                  <Fragment key={label}>
                    <dt className="text-slate-500">{label}</dt>
                    <dd className="break-all text-slate-200 select-text">{value}</dd>
                  </Fragment>
                ))}
              </dl>
            ) : (
              <p className={`text-xs ${service.error ? 'text-amber-300' : 'text-slate-500'}`}>
                {service.error
                  ? t('explorer.results.notIdentified', { error: service.error })
                  : t('explorer.results.openOnly')}
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Équipements trouvés : progression, filtre, export et tableau dépliable. */
export default function ResultsCard({ status, onClear, onNavigate }) {
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState(() => new Set())
  const [error, setError] = useState(null)
  const devices = status.devices
  const shown = useMemo(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return devices
    return devices.filter((d) => {
      const text = searchText(d)
      return words.every((w) => text.includes(w))
    })
  }, [devices, filter])

  const toggle = (address) =>
    setOpen((s) => {
      const next = new Set(s)
      if (!next.delete(address)) next.add(address)
      return next
    })
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')

  return (
    <Card
      id="explorer.results"
      title={t('explorer.results.title', { count: devices.length })}
      className="shrink-0"
      actions={
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            disabled={!devices.length}
            title={t('explorer.results.exportCsv')}
            onClick={() => download(`sulfur-explorer-${stamp}.csv`, toCsv(devices), 'text/csv')}
          >
            <FontAwesomeIcon icon={faFileCsv} className="size-3.5" />
            CSV
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!devices.length}
            title={t('explorer.results.exportJson')}
            onClick={() =>
              download(`sulfur-explorer-${stamp}.json`, JSON.stringify(devices, null, 2), 'application/json')
            }
          >
            <FontAwesomeIcon icon={faFileCode} className="size-3.5" />
            JSON
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={status.running || (!devices.length && !status.progress)}
            title={t('explorer.results.clear')}
            onClick={onClear}
          >
            <FontAwesomeIcon icon={faTrash} className="size-3.5" />
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <Progress status={status} />
        <ErrorBanner error={status.error ?? error} onClose={error ? () => setError(null) : undefined} />
        {devices.length > 0 && (
          <Input
            value={filter}
            placeholder={t('explorer.results.filter')}
            onChange={(e) => setFilter(e.target.value)}
          />
        )}
        {devices.length ? (
          <div className="max-h-[60vh] overflow-auto group-data-resized/card:max-h-none">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="sticky top-0 z-10 bg-ink-900 text-left text-xs text-slate-500">
                <tr>
                  <th className="w-6" />
                  <th className="pb-2 font-medium">{t('explorer.results.address')}</th>
                  <th className="pb-2 font-medium">{t('explorer.results.name')}</th>
                  <th className="pb-2 font-medium">{t('explorer.results.services')}</th>
                  <th className="pb-2 font-medium">{t('explorer.results.identity')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((device) => {
                  const expanded = open.has(device.address)
                  return (
                    <Fragment key={device.address}>
                      <tr
                        className="cursor-pointer border-t border-ink-800 align-top hover:bg-ink-850"
                        onClick={() => toggle(device.address)}
                      >
                        <td className="py-1.5 text-slate-500">
                          <FontAwesomeIcon icon={expanded ? faChevronDown : faChevronRight} className="size-3" />
                        </td>
                        <td className="py-1.5 pr-3 font-mono text-[13px] text-sulfur-300 select-text">
                          {device.address}
                        </td>
                        <td className="py-1.5 pr-3 text-slate-300 select-text">{device.name ?? ''}</td>
                        <td className="py-1.5 pr-3">
                          <div className="flex flex-wrap gap-1">
                            {device.services.map((s) => (
                              <ServiceChip key={`${s.id}-${s.port}`} service={s} />
                            ))}
                          </div>
                        </td>
                        <td className="min-w-48 py-1.5 break-words text-slate-300">{deviceSummary(device)}</td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td />
                          <td colSpan={4}>
                            <DeviceDetails device={device} onNavigate={onNavigate} onError={setError} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
            {!shown.length && <p className="py-3 text-sm text-slate-500">{t('explorer.results.noMatch')}</p>}
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            {status.running
              ? t('explorer.results.searching')
              : status.progress
                ? t('explorer.results.none')
                : t('explorer.results.empty')}
          </p>
        )}
      </div>
    </Card>
  )
}
