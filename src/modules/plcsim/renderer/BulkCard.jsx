import { useEffect, useMemo, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faArrowRight,
  faBolt,
  faCircleCheck,
  faCircleQuestion,
  faCircleXmark,
  faCode,
  faEye,
  faEyeSlash,
  faFileCsv,
  faFileExport,
  faFileImport,
  faGlasses,
  faPen,
  faPlusMinus,
  faRightLeft,
  faRotateLeft,
  faSpinner,
  faTriangleExclamation,
  faXmark
} from '@fortawesome/free-solid-svg-icons'
import { getLocale } from '@azerxim/sulfur-sdk'
import {
  Button,
  Card,
  Checkbox,
  ErrorBanner,
  Field,
  Input,
  Select,
  Tabs,
  usePersistentState
} from '@azerxim/sulfur-sdk/ui'
import { bulkItems, compileRegex, expandTemplate, highlightMatch, matchTags, supportsOperation } from '../shared/bulk'
import { csvAssignments, tagsCsv } from '../shared/csv'
import { plcsimApi } from './api'
import BulkPresets from './BulkPresets'
import { formatValue, InstanceSelect, TagTableBar } from './common'
import RegexHelper from './RegexHelper'
import { t } from '../shared/i18n'

/** Lignes de l'aperçu affichées par page (les opérations portent sur toutes). */
const PAGE = 200

/** Opérations proposées, avec leur icône. */
const OPERATIONS = [
  ['set', faPen],
  ['toggle', faRightLeft],
  ['add', faPlusMinus]
]

/** Filtres de l'aperçu : [id, couleur du compteur]. */
const FILTERS = [
  ['all', 'text-slate-300'],
  ['change', 'text-sulfur-300'],
  ['unchanged', 'text-slate-400'],
  ['skipped', 'text-slate-400'],
  ['written', 'text-emerald-300'],
  ['error', 'text-red-300']
]

/** Valeur prévue d'une variable, d'après la dernière lecture (aperçu, sans conversion de type). */
function preview(operation, tag, regex, value, current) {
  if (!supportsOperation(operation, tag.type)) return null
  if (operation === 'set') return expandTemplate(value, tag.name.match(regex))
  const known = current && !current.error && current.value !== null
  if (operation === 'toggle') return known ? String(!current.value) : t('plcsim.bulk.inverted')
  const delta = Number(value)
  if (String(value).trim() === '' || !Number.isFinite(delta)) return '—'
  return known ? formatValue(Number(current.value) + delta) : `${delta >= 0 ? '+' : ''}${delta}`
}

/**
 * Résultat d'une écriture sur plusieurs instances (détail `instances`) : `error` résume les échecs,
 * regroupés par message ; null si toutes les instances ont été écrites.
 */
function summarize(result) {
  if (!result.instances) return result
  const failed = result.instances.filter((i) => i.error)
  if (!failed.length) return { ...result, error: null }
  const groups = new Map()
  for (const f of failed) groups.set(f.error, [...(groups.get(f.error) ?? []), f.instance])
  const lines = [...groups].map(([message, refs]) =>
    t('plcsim.bulk.instances.failure', { instances: refs.join(', '), message })
  )
  const head = t('plcsim.bulk.instances.failed', { count: failed.length, total: result.instances.length })
  return { ...result, error: [head, ...lines].join('\n') }
}

/** Nom avec la partie qui correspond à l'expression surlignée (groupes capturés en info-bulle). */
function HighlightedName({ name, regex }) {
  const h = highlightMatch(name, regex)
  if (!h) return name
  return (
    <span title={h.groups.map(([k, v]) => `${k} = ${v}`).join('\n') || undefined}>
      {h.before}
      <mark className="rounded-sm bg-sulfur-400/20 text-sulfur-200">{h.match}</mark>
      {h.after}
    </span>
  )
}

/** Étape numérotée de la carte (sélection, opération, aperçu). */
function Step({ number, title, actions, children }) {
  return (
    <section className="flex flex-col gap-3 border-t border-ink-800 pt-4 first:border-t-0 first:pt-0">
      <div className="flex min-h-8 flex-wrap items-center gap-2">
        <span className="flex size-5 items-center justify-center rounded-full bg-sulfur-400/15 text-[11px] font-semibold text-sulfur-300">
          {number}
        </span>
        <h3 className="text-sm font-medium text-slate-200">{title}</h3>
        {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

/** Résultat d'une ligne de l'aperçu (icône et texte). */
function RowStatus({ row }) {
  const [icon, tone, text] = row.problem
    ? [faTriangleExclamation, 'text-amber-300', row.problem]
    : row.result?.error
      ? [faCircleXmark, 'text-red-300', row.result.error]
      : row.result
        ? [
            faCircleCheck,
            'text-emerald-300',
            row.result.instances
              ? t('plcsim.bulk.instances.written', { count: row.result.instances.length })
              : t('plcsim.bulk.written')
          ]
        : row.kind === 'skipped'
          ? [null, 'text-slate-600', t('plcsim.bulk.skipped')]
          : row.kind === 'unchanged'
            ? [null, 'text-slate-500', t('plcsim.bulk.unchanged')]
            : [null, '', null]
  if (!text) return null
  return (
    <span className={`flex items-start gap-1.5 ${tone}`}>
      {icon && <FontAwesomeIcon icon={icon} className="mt-0.5 size-3 shrink-0" />}
      <span className="whitespace-pre-line">{text}</span>
    </span>
  )
}

/**
 * Modifications groupées : les variables de la table dont le nom correspond à une expression
 * régulière (ou listées dans un fichier CSV) sont lues, écrites (valeur pouvant reprendre les
 * groupes capturés), inversées, incrémentées, exportées, ajoutées aux surveillances ou retirées de
 * celles-ci. La dernière modification peut être annulée.
 */
export default function BulkCard({ status, instance, onSelect, tagTable }) {
  const [current, setCurrent] = useState({})
  const [results, setResults] = useState({})
  const [csv, setCsv] = useState(null)
  const [busy, setBusy] = useState(null)
  const [armed, setArmed] = useState(null)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const [filter, setFilter] = useState('all')
  const [shown, setShown] = useState(PAGE)
  const [form, setForm] = usePersistentState('plcsim', 'bulk', {
    source: 'regex',
    pattern: '',
    caseSensitive: false,
    dataType: '',
    operation: 'set',
    value: '',
    helper: false,
    allInstances: false
  })
  const connected = status.connected
  const running = instance && instance.state !== 'Off'
  // Autres instances sous tension (tous PC connectés) : cibles de l'option « toutes les instances ».
  const others = useMemo(
    () => (status.instances ?? []).filter((i) => i.state !== 'Off' && i.ref !== instance?.ref),
    [status.instances, instance?.ref]
  )
  const everywhere = !!form.allInstances && others.length > 0
  const targetCount = everywhere ? others.length + 1 : 1
  const tags = tagTable.tags
  const csvMode = form.source === 'csv'
  const update = (patch) => setForm((f) => ({ ...f, ...patch }))

  // Nouvelle instance ou nouvelle table : valeurs et résultats à relire.
  useEffect(() => {
    setCurrent({})
    setResults({})
    setError(null)
  }, [instance?.ref, tags])

  // Toute modification de la sélection ou de l'opération demande une nouvelle confirmation.
  useEffect(
    () => setArmed(null),
    [
      form.source,
      form.pattern,
      form.caseSensitive,
      form.dataType,
      form.operation,
      form.value,
      tags,
      csv,
      everywhere,
      targetCount
    ]
  )
  // Nouvelle sélection : aperçu depuis le début.
  useEffect(() => setShown(PAGE), [form.source, form.pattern, form.caseSensitive, form.dataType, tags, csv, filter])
  // Confirmation abandonnée après 4 s ou avec Échap.
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(null), 4000)
    const onKey = (e) => e.key === 'Escape' && setArmed(null)
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKey)
    }
  }, [armed])

  const { regex, regexError } = useMemo(() => {
    try {
      return { regex: compileRegex(form.pattern, { caseSensitive: form.caseSensitive }), regexError: null }
    } catch (err) {
      return { regex: null, regexError: err.message }
    }
  }, [form.pattern, form.caseSensitive])

  const byName = useMemo(() => new Map((tags ?? []).map((tag) => [tag.name, tag])), [tags])
  const dataTypes = useMemo(() => [...new Set((tags ?? []).map((tag) => tag.dataType))].sort(), [tags])
  const matches = useMemo(() => matchTags(tags, regex, { dataType: form.dataType }), [tags, regex, form.dataType])

  // Lignes du fichier CSV associées aux variables de la table.
  const csvRows = useMemo(
    () =>
      csv
        ? [
            ...csv.rows.map((row) => ({ ...row, tag: byName.get(row.name) ?? null })),
            ...csv.errors.map((e) => ({ ...e, tag: byName.get(e.name) ?? null, invalid: e.message }))
          ].sort((a, b) => a.line - b.line)
        : [],
    [csv, byName]
  )

  const operation = csvMode ? 'set' : form.operation
  const items = useMemo(() => {
    if (csvMode)
      return csvRows.filter((r) => r.tag && !r.invalid).map((r) => ({ name: r.name, type: r.tag.type, value: r.value }))
    return regex ? bulkItems(matches, regex, form.operation, form.value) : []
  }, [csvMode, csvRows, matches, regex, form.operation, form.value])
  const selection = useMemo(
    () => (csvMode ? csvRows.filter((r) => r.tag).map((r) => r.tag) : matches),
    [csvMode, csvRows, matches]
  )

  const watched = useMemo(() => {
    if (!instance) return []
    const names = new Set(selection.map((tag) => tag.name))
    return (status.watches ?? []).filter((w) => w.instance === instance.ref && w.kind === 'tag' && names.has(w.name))
  }, [status.watches, selection, instance])

  // Lignes de l'aperçu : variable, valeur prévue, nature (à modifier, inchangée, ignorée) et résultat.
  const rows = useMemo(() => {
    const list = csvMode
      ? csvRows.map((r) => ({
          key: `${r.line}:${r.name}`,
          name: r.name,
          tag: r.tag,
          next: r.invalid ? null : r.value,
          problem: r.invalid ? t('plcsim.bulk.csv.missingValue') : !r.tag ? t('plcsim.bulk.csv.unknownTag') : null
        }))
      : matches.map((tag) => ({
          key: tag.name,
          name: tag.name,
          tag,
          next: preview(form.operation, tag, regex, form.value, current[tag.name]),
          problem: null
        }))
    return list.map((row) => {
      const cur = current[row.name]
      const known = cur && !cur.error && cur.value !== null && cur.value !== undefined
      const kind = row.problem
        ? 'error'
        : row.next === null
          ? 'skipped'
          : known && String(row.next) === formatValue(cur.value)
            ? 'unchanged'
            : 'change'
      return { ...row, kind, current: cur, result: results[row.name] }
    })
  }, [csvMode, csvRows, matches, form.operation, form.value, regex, current, results])

  const counts = useMemo(() => {
    const c = { all: rows.length, change: 0, unchanged: 0, skipped: 0, written: 0, error: 0 }
    for (const row of rows) {
      if (row.kind !== 'error') c[row.kind]++
      if (row.problem || row.result?.error) c.error++
      else if (row.result) c.written++
    }
    return c
  }, [rows])

  const visible = useMemo(() => {
    if (filter === 'all') return rows
    if (filter === 'written') return rows.filter((r) => r.result && !r.result.error)
    if (filter === 'error') return rows.filter((r) => r.problem || r.result?.error)
    return rows.filter((r) => r.kind === filter)
  }, [rows, filter])

  // Un filtre vidé (nouvelle sélection, résultats effacés) revient à « Toutes ».
  useEffect(() => {
    if (filter !== 'all' && !counts[filter]) setFilter('all')
  }, [filter, counts])

  async function run(name, action) {
    setBusy(name)
    setError(null)
    setNotice(null)
    try {
      return await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  const index = (list) => Object.fromEntries(list.map((r) => [r.name, summarize(r)]))

  const read = async (list) => {
    const values = await plcsimApi.bulkRead(
      instance.ref,
      list.map((tag) => ({ name: tag.name, type: tag.type }))
    )
    setCurrent((c) => ({ ...c, ...index(values) }))
    return index(values)
  }

  const readValues = () => run('read', () => read(selection))

  // Valeur à ajouter invalide : rien à appliquer.
  const invalidDelta =
    !csvMode && form.operation === 'add' && (String(form.value).trim() === '' || !Number.isFinite(Number(form.value)))
  const canApply = !busy && running && items.length > 0 && !invalidDelta

  const apply = () => {
    if (!canApply) return
    if (armed !== 'apply') return setArmed('apply')
    setArmed(null)
    return run('apply', async () => {
      setResults(index(await plcsimApi.bulkWrite(instance.ref, { operation, items, allInstances: everywhere })))
      await read(items)
    })
  }

  const undo = () => {
    if (armed !== 'undo') return setArmed('undo')
    setArmed(null)
    return run('undo', async () => {
      const last = status.bulkUndo
      const list = await plcsimApi.bulkUndo()
      setResults(index(list))
      if (last?.instances?.includes(instance.ref)) await read(list.map((r) => byName.get(r.name)).filter(Boolean))
      setNotice(t('plcsim.undo.done', { count: list.filter((r) => !r.error).length }))
    })
  }

  const importCsv = () =>
    run('import', async () => {
      const file = await plcsimApi.importCsv()
      if (!file) return
      const parsed = csvAssignments(file.content)
      setCsv({ name: file.name, ...parsed })
      setResults({})
    })

  const exportCsv = () =>
    run('export', async () => {
      const values = await read(selection)
      const saved = await plcsimApi.exportCsv(`${instance.name}-tags.csv`, tagsCsv(selection, values))
      if (saved) setNotice(t('plcsim.bulk.csv.exported', { count: selection.length, path: saved.filePath }))
    })

  const watchAll = () =>
    run('watch', () =>
      plcsimApi.addWatches(
        selection.map((tag) => ({
          instance: instance.ref,
          kind: 'tag',
          name: tag.name,
          type: tag.type,
          dataType: tag.dataType
        }))
      )
    )

  const unwatchAll = () => run('unwatch', () => plcsimApi.removeWatches(watched.map((w) => w.id)))

  const lastBulk = status.bulkUndo
  const spin = (name, icon) => (
    <FontAwesomeIcon
      icon={busy === name ? faSpinner : icon}
      className={`size-3.5 ${busy === name ? 'animate-spin' : ''}`}
    />
  )

  const selectionStep = (
    <Step number={1} title={t('plcsim.bulk.steps.select')}>
      <div className="flex items-center gap-3 overflow-x-auto">
        <Tabs
          value={form.source}
          onChange={(source) => update({ source })}
          tabs={[
            { id: 'regex', label: t('plcsim.bulk.sources.regex'), icon: faCode },
            { id: 'csv', label: t('plcsim.bulk.sources.csv'), icon: faFileCsv }
          ]}
        />
        {!csvMode && (
          <div className="ml-auto shrink-0">
            <BulkPresets form={form} onLoad={(values) => update(values)} />
          </div>
        )}
      </div>

      {csvMode ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={!!busy} onClick={importCsv}>
              {spin('import', faFileImport)} {csv ? t('plcsim.bulk.csv.replace') : t('plcsim.bulk.csv.import')}
            </Button>
            {csv && (
              <span className="flex min-w-0 items-center gap-2 rounded-md border border-ink-800 bg-ink-950/40 py-1 pr-1 pl-2.5 text-xs">
                <FontAwesomeIcon icon={faFileCsv} className="size-3.5 text-slate-500" />
                <span className="truncate font-medium text-slate-200" title={csv.name}>
                  {csv.name}
                </span>
                <span className="text-slate-500">
                  {t('plcsim.bulk.csv.summary', {
                    rows: csv.rows.length + csv.errors.length,
                    known: items.length,
                    unknown: csvRows.filter((r) => !r.tag).length
                  })}
                </span>
                <Button size="icon" variant="ghost" title={t('plcsim.bulk.csv.clear')} onClick={() => setCsv(null)}>
                  <FontAwesomeIcon icon={faXmark} className="size-3" />
                </Button>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">{t('plcsim.bulk.csv.hint')}</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(10rem,1fr)] items-end gap-3">
            <Field label={t('plcsim.bulk.pattern')}>
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Input
                    className={`pr-36 font-mono ${regexError ? 'border-red-500/60!' : ''}`}
                    value={form.pattern}
                    placeholder="^Motor_(\d+)\.Speed$"
                    spellCheck={false}

                    onChange={(e) => update({ pattern: e.target.value })}
                  />
                  <div className="absolute inset-y-0 right-1 flex items-center gap-1">
                    {regex && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                          matches.length ? 'bg-sulfur-400/15 text-sulfur-300' : 'bg-ink-800 text-slate-500'
                        }`}
                      >
                        {t('plcsim.bulk.matchCount', { count: matches.length })}
                      </span>
                    )}
                    {form.pattern && (
                      <Button
                        size="icon"
                        variant="ghost"
                        title={t('plcsim.bulk.clear')}
                        onClick={() => update({ pattern: '' })}
                      >
                        <FontAwesomeIcon icon={faXmark} className="size-3" />
                      </Button>
                    )}
                  </div>
                </div>
                <Button
                  variant={form.helper ? 'secondary' : 'ghost'}
                  title={t('plcsim.regex.toggle')}
                  aria-pressed={form.helper}
                  onClick={() => update({ helper: !form.helper })}
                >
                  <FontAwesomeIcon icon={faCircleQuestion} className="size-4" /> {t('plcsim.regex.help')}
                </Button>
              </div>
            </Field>
            <Field label={t('ui.type')}>
              <Select value={form.dataType} onChange={(e) => update({ dataType: e.target.value })}>
                <option value="">{t('plcsim.bulk.allTypes')}</option>
                {dataTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="-mt-1 flex flex-wrap items-center gap-3">
            <Checkbox
              label={t('plcsim.bulk.caseSensitive')}
              checked={form.caseSensitive}
              onChange={(e) => update({ caseSensitive: e.target.checked })}
            />
            {regexError ? (
              <span className="flex items-center gap-1.5 text-xs text-red-300">
                <FontAwesomeIcon icon={faTriangleExclamation} className="size-3" /> {regexError}
              </span>
            ) : (
              !regex && <span className="text-xs text-slate-500">{t('plcsim.bulk.noPattern')}</span>
            )}
          </div>
          {form.helper && (
            <RegexHelper pattern={form.pattern} onChange={(pattern) => update({ pattern })} tags={tags} />
          )}
        </>
      )}
    </Step>
  )

  const operationStep = (
    <Step number={2} title={t('plcsim.bulk.steps.operation')}>
      {csvMode ? (
        <p className="text-xs text-slate-500">{t('plcsim.bulk.csv.operation')}</p>
      ) : (
        <div className="flex flex-wrap items-start gap-3">
          <Tabs
            value={form.operation}
            onChange={(op) => update({ operation: op })}
            tabs={OPERATIONS.map(([id, icon]) => ({ id, icon, label: t(`plcsim.bulk.operations.${id}`) }))}
          />
          {form.operation !== 'toggle' && (
            <Input
              className={`w-64 font-mono ${invalidDelta && form.value !== '' ? 'border-red-500/60!' : ''}`}
              aria-label={form.operation === 'add' ? t('plcsim.bulk.delta') : t('ui.value')}
              value={form.value}
              placeholder={
                form.operation === 'set' ? t('plcsim.bulk.valuePlaceholder') : t('plcsim.bulk.deltaPlaceholder')
              }
              onChange={(e) => update({ value: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && apply()}
            />
          )}
          <p className="w-full text-xs text-slate-500">{t(`plcsim.bulk.hints.${form.operation}`)}</p>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <Checkbox
          label={t('plcsim.bulk.instances.label', { count: others.length })}
          checked={!!form.allInstances}
          disabled={!others.length}
          onChange={(e) => update({ allInstances: e.target.checked })}
        />
        <p className="text-xs text-slate-500" title={others.map((i) => i.ref).join('\n') || undefined}>
          {others.length
            ? t('plcsim.bulk.instances.hint', { instance: instance.ref })
            : t('plcsim.bulk.instances.none')}
        </p>
      </div>

      <div
        className={`flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 transition-colors ${
          armed === 'apply' ? 'border-red-500/40 bg-red-500/5' : 'border-ink-800 bg-ink-950/40'
        }`}
      >
        <span className="min-w-0 flex-1 text-xs text-slate-400">
          {armed === 'apply'
            ? everywhere
              ? t('plcsim.bulk.instances.armed', { count: items.length, instances: targetCount })
              : t('plcsim.bulk.armed', { count: items.length, instance: instance.ref })
            : !running
              ? t('plcsim.variables.needsPower')
              : invalidDelta
                ? t('plcsim.bulk.needsDelta')
                : items.length
                  ? everywhere
                    ? t('plcsim.bulk.instances.ready', { count: items.length, instances: targetCount })
                    : t('plcsim.bulk.ready', { count: items.length, instance: instance.ref })
                  : t('plcsim.bulk.nothing')}
        </span>
        {armed === 'apply' && (
          <Button variant="ghost" onClick={() => setArmed(null)}>
            {t('plcsim.bulk.cancel')}
          </Button>
        )}
        <Button variant={armed === 'apply' ? 'danger' : 'primary'} disabled={!canApply} onClick={apply}>
          <FontAwesomeIcon
            icon={busy === 'apply' ? faSpinner : faBolt}
            className={`size-4 ${busy === 'apply' ? 'animate-spin' : ''}`}
          />{' '}
          {armed === 'apply'
            ? t('plcsim.bulk.confirm', { count: items.length })
            : t('plcsim.bulk.apply', { count: items.length })}
        </Button>
      </div>

      {lastBulk && (
        <div className="flex flex-wrap items-center gap-3 px-1 text-xs text-slate-500">
          <FontAwesomeIcon icon={faRotateLeft} className="size-3" />
          <span className="min-w-0 flex-1">
            {t(lastBulk.instances?.length > 1 ? 'plcsim.undo.lastMany' : 'plcsim.undo.last', {
              operation: t(`plcsim.bulk.operations.${lastBulk.operation}`),
              count: lastBulk.count,
              instance: lastBulk.instances?.[0] ?? lastBulk.instance,
              instances: lastBulk.instances?.length ?? 1,
              time: new Date(lastBulk.time).toLocaleTimeString(getLocale(), { hour12: false })
            })}
          </span>
          <Button size="sm" variant={armed === 'undo' ? 'danger' : 'ghost'} disabled={!!busy} onClick={undo}>
            {spin('undo', faRotateLeft)} {armed === 'undo' ? t('plcsim.undo.confirm') : t('plcsim.undo.action')}
          </Button>
        </div>
      )}
    </Step>
  )

  const previewStep = (
    <Step
      number={3}
      title={t('plcsim.bulk.steps.preview')}
      actions={
        <>
          <Button size="sm" disabled={!!busy || !running || !selection.length} onClick={readValues}>
            {spin('read', faGlasses)} {t('plcsim.bulk.read')}
          </Button>
          {!csvMode && (
            <Button size="sm" disabled={!!busy || !running || !selection.length} onClick={exportCsv}>
              {spin('export', faFileExport)} {t('plcsim.bulk.csv.exportShort')}
            </Button>
          )}
          <Button
            size="sm"
            disabled={!!busy || !selection.length}
            onClick={watchAll}
            title={t('plcsim.bulk.watch', { count: selection.length })}
          >
            {spin('watch', faEye)} {t('plcsim.bulk.watchShort')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!!busy || !watched.length}
            onClick={unwatchAll}
            title={t('plcsim.bulk.unwatch', { count: watched.length })}
          >
            {spin('unwatch', faEyeSlash)} {t('plcsim.bulk.unwatchShort', { count: watched.length })}
          </Button>
        </>
      }
    >
      {notice && <p className="text-xs break-all text-emerald-300">{notice}</p>}
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-ink-800 px-3 py-6 text-center text-xs text-slate-500">
          {csvMode
            ? csv
              ? t('plcsim.bulk.csv.empty')
              : t('plcsim.bulk.csv.none')
            : regex
              ? t('plcsim.bulk.empty')
              : t('plcsim.bulk.noPattern')}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('plcsim.bulk.filter')}>
            {FILTERS.filter(([id]) => id === 'all' || counts[id] > 0).map(([id, tone]) => (
              <button
                key={id}
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                  filter === id
                    ? 'border-ink-700 bg-ink-850 text-slate-100'
                    : 'border-ink-800 text-slate-400 hover:border-ink-700 hover:text-slate-200'
                }`}
              >
                {t(`plcsim.bulk.filters.${id}`)}
                <span className={`font-medium tabular-nums ${tone}`}>{counts[id]}</span>
              </button>
            ))}
          </div>
          <div className="max-h-[32rem] group-data-resized/card:max-h-none overflow-auto rounded-md border border-ink-800">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-[1] bg-ink-900 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-1.5 font-medium">{t('ui.name')}</th>
                  <th className="px-3 py-1.5 font-medium">{t('ui.type')}</th>
                  <th className="px-3 py-1.5 font-medium">{t('plcsim.bulk.current')}</th>
                  <th className="w-6 px-0 py-1.5">
                    <span className="sr-only">→</span>
                  </th>
                  <th className="px-3 py-1.5 font-medium">{t('plcsim.bulk.next')}</th>
                  <th className="px-3 py-1.5 font-medium">{t('plcsim.bulk.status')}</th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, shown).map((row) => {
                  const cur = row.current
                  const dim = row.kind === 'skipped' || row.kind === 'unchanged'
                  return (
                    <tr
                      key={row.key}
                      className={`border-t border-ink-800 hover:bg-ink-850/40 ${dim ? 'opacity-60' : ''}`}
                    >
                      <td className="px-3 py-1 font-mono text-[13px] break-all text-slate-200 select-text">
                        {csvMode ? row.name : <HighlightedName name={row.name} regex={regex} />}
                      </td>
                      <td className="px-3 py-1 text-xs whitespace-nowrap text-slate-400">{row.tag?.dataType ?? '—'}</td>
                      <td
                        className={`px-3 py-1 font-mono text-[13px] tabular-nums select-text ${
                          cur?.error ? 'font-sans text-xs text-red-300' : 'text-slate-300'
                        }`}
                      >
                        {cur ? (cur.error ?? formatValue(cur.value)) : <span className="text-slate-600">—</span>}
                      </td>
                      <td className="px-0 py-1 text-center text-slate-600">
                        {row.kind === 'change' && <FontAwesomeIcon icon={faArrowRight} className="size-3" />}
                      </td>
                      <td
                        className={`px-3 py-1 font-mono text-[13px] tabular-nums select-text ${
                          row.kind === 'change' ? 'text-sulfur-300' : 'text-slate-500'
                        }`}
                      >
                        {row.next ?? '—'}
                      </td>
                      <td className="px-3 py-1 text-xs">
                        <RowStatus row={row} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {visible.length > shown && (
              <div className="flex items-center justify-center gap-3 border-t border-ink-800 px-3 py-2 text-xs text-slate-500">
                {t('plcsim.bulk.shown', { count: shown, total: visible.length })}
                <Button size="sm" variant="ghost" onClick={() => setShown((n) => n + PAGE)}>
                  {t('plcsim.bulk.more', { count: Math.min(PAGE, visible.length - shown) })}
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </Step>
  )

  return (
    <Card
      id="plcsim.bulk"
      title={instance ? t('plcsim.bulk.title', { name: instance.ref }) : t('plcsim.bulk.titleNone')}
      className="shrink-0"
      actions={<InstanceSelect status={status} instance={instance} onSelect={onSelect} />}
    >
      {!connected || !instance ? (
        <p className="text-sm text-slate-500">{t('plcsim.variables.noInstance')}</p>
      ) : (
        <div className="flex flex-col gap-4">
          <TagTableBar tagTable={tagTable} running={running} />
          {!tags ? (
            <p className="rounded-md border border-dashed border-ink-800 px-3 py-6 text-center text-xs text-slate-500">
              {running ? t('plcsim.bulk.loadFirst') : t('plcsim.variables.needsPower')}
            </p>
          ) : (
            <div className="flex flex-col gap-4 rounded-md border border-ink-800 p-4">
              {selectionStep}
              {operationStep}
              {previewStep}
            </div>
          )}
          <ErrorBanner
            error={error ?? tagTable.error}
            onClose={() => (error ? setError(null) : tagTable.clearError())}
          />
        </div>
      )}
    </Card>
  )
}
