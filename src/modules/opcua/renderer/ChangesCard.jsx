import { useEffect, useMemo, useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faEraser, faMagnifyingGlass, faPause, faPlay } from '@fortawesome/free-solid-svg-icons'
import { Button, Card } from '@azerxim/sulfur-sdk/ui'
import { formatDateTime, formatValue } from './format'
import CopyButton from './CopyButton'
import { t } from '../shared/i18n'

/** Changements affichés au plus (les plus récents ; le process principal en garde autant). */
const MAX_SHOWN = 1000

/** Texte comparable sans casse ni accents (filtre). */
const normalize = (text) =>
  String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

/** Phrase décrivant un changement : « Ligne1/Vitesse.x : 12 → 13 ». */
export function describeChange(c) {
  const name = `${c.label}${c.field}`
  if (c.kind === 'initial') return t('opcua.client.changeInitial', { name, value: formatValue(c.new) })
  if (c.kind === 'status') return t('opcua.client.changeStatus', { name, old: c.old ?? '—', value: c.new ?? '—' })
  return t('opcua.client.changeValue', { name, old: formatValue(c.old), value: formatValue(c.new) })
}

/**
 * Visualiseur des changements des variables surveillées : première valeur reçue, puis chaque
 * changement de valeur (un par champ modifié d'une structure) ou de statut, du plus récent au plus
 * ancien. L'historique est tenu par le process principal : il est conservé en changeant de page.
 */
export default function ChangesCard({ api, onError }) {
  const [changes, setChanges] = useState([])
  const [paused, setPaused] = useState(false)
  const [query, setQuery] = useState('')
  const reportError = useRef(onError)
  reportError.current = onError

  useEffect(() => {
    let alive = true
    api
      .changes()
      .then((list) => alive && setChanges(list.slice(-MAX_SHOWN).reverse()))
      .catch((err) => reportError.current(err.message))
    const off = api.onChanges((batch) => setChanges((all) => [...[...batch].reverse(), ...all].slice(0, MAX_SHOWN)))
    return () => {
      alive = false
      off?.()
    }
  }, [api])

  // En pause : la liste affichée est figée (les changements continuent d'être reçus).
  const [frozen, setFrozen] = useState(null)
  const togglePause = () => {
    setFrozen(paused ? null : changes)
    setPaused(!paused)
  }
  const source = paused ? frozen : changes
  const q = normalize(query.trim())
  const shown = useMemo(
    () => (q ? source.filter((c) => normalize(`${c.label}${c.field} ${c.nodeId}`).includes(q)) : source),
    [source, q]
  )

  const clear = () =>
    api
      .clearChanges()
      .then(() => {
        setChanges([])
        setFrozen(paused ? [] : null)
      })
      .catch((err) => onError(err.message))
  /** Changements affichés, du plus ancien au plus récent, une ligne chacun. */
  const asText = () =>
    [...shown]
      .reverse()
      .map((c) => `${c.time}\t${describeChange(c)}`)
      .join('\n')

  return (
    <Card
      id="opcua.client.changes"
      title={t('opcua.client.changes', { count: changes.length })}
      className="min-h-64 shrink-0"
      actions={
        <>
          <label className="flex h-7 w-48 items-center gap-2 rounded-md border border-ink-800 bg-ink-950 px-2 text-slate-500 focus-within:border-sulfur-400">
            <FontAwesomeIcon icon={faMagnifyingGlass} className="size-3 shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('opcua.client.filterChanges')}
              aria-label={t('opcua.client.filterChanges')}
              className="h-full min-w-0 flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </label>
          <Button variant="ghost" size="sm" onClick={togglePause}>
            <FontAwesomeIcon icon={paused ? faPlay : faPause} className="size-3.5" />{' '}
            {paused ? t('opcua.client.resume') : t('opcua.client.pause')}
          </Button>
          <CopyButton text={asText} label={t('opcua.client.copyAll')} title={t('opcua.client.copyChanges')} />
          <Button variant="ghost" size="sm" disabled={!changes.length} onClick={clear}>
            <FontAwesomeIcon icon={faEraser} className="size-3.5" /> {t('opcua.client.clearChanges')}
          </Button>
        </>
      }
    >
      <div className="h-full max-h-96 group-data-resized/card:max-h-none overflow-auto">
        {!shown.length ? (
          <p className="text-sm text-slate-500">{t('opcua.client.noChanges')}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-ink-900 text-left text-xs text-slate-500">
              <tr>
                <th className="pb-2 font-medium">{t('opcua.client.time')}</th>
                <th className="pb-2 font-medium">{t('opcua.client.variable')}</th>
                <th className="pb-2 font-medium">{t('opcua.client.oldValue')}</th>
                <th className="pb-2 font-medium">{t('opcua.client.newValueShort')}</th>
              </tr>
            </thead>
            <tbody className="font-mono text-[13px]">
              {shown.map((c) => (
                <tr key={c.id} className="border-t border-ink-800 align-top" title={describeChange(c)}>
                  <td className="py-1 pr-3 whitespace-nowrap text-slate-400 tabular-nums">{formatDateTime(c.time)}</td>
                  <td className="py-1 pr-3 break-all text-slate-300">
                    {c.label}
                    {c.field && <span className="text-slate-500">{c.field}</span>}
                    {c.kind !== 'value' && (
                      <span className="ml-2 rounded bg-ink-800 px-1.5 py-px font-sans text-[11px] text-slate-400">
                        {t(`opcua.client.changeKinds.${c.kind}`)}
                      </span>
                    )}
                  </td>
                  <td className="py-1 pr-3 break-all text-slate-500">
                    {c.kind === 'initial' ? '' : c.kind === 'status' ? (c.old ?? '—') : formatValue(c.old)}
                  </td>
                  <td className="py-1 break-all text-sulfur-300">
                    {c.kind === 'status' ? (c.new ?? '—') : formatValue(c.new)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Card>
  )
}
