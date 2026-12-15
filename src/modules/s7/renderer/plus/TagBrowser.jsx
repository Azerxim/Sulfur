import { useCallback, useEffect, useState } from 'react'
import { faArrowsRotate, faChevronDown, faChevronRight, faDatabase, faLock } from '@fortawesome/free-solid-svg-icons'
import { Button, Icon } from '@azerxim/sulfur-sdk/ui'
import { formatSymbol } from '../../shared/plus/symbols'
import { t } from '../../shared/i18n'

const typeLabel = (m) => {
  if (m.kind === 'struct') return 'Struct'
  if (m.kind === 'structArray') return `Array[${m.lowerBound}..${m.lowerBound + m.count - 1}] of Struct`
  if (m.kind === 'array') return `Array[${m.lowerBound}..${m.lowerBound + m.count - 1}] of ${m.typeName}`
  if (m.maxLength) return `${m.typeName}[${m.maxLength}]`
  return m.typeName
}

/** Membres d'informations de type, chargés à l'ouverture du nœud. */
function Members({ api, tiRid, path, depth, onSelect, selected, onError }) {
  const [members, setMembers] = useState(null)
  const [open, setOpen] = useState({})

  useEffect(() => {
    api
      .members(tiRid)
      .then(setMembers)
      .catch((err) => {
        setMembers([])
        onError(err.message)
      })
  }, [api, tiRid, onError])

  if (!members)
    return (
      <div className="py-1 text-xs text-slate-500" style={{ paddingLeft: depth * 16 + 20 }}>
        {t('ui.loading')}
      </div>
    )
  if (!members.length)
    return (
      <div className="py-1 text-xs text-slate-500" style={{ paddingLeft: depth * 16 + 20 }}>
        {t('s7.plus.browser.empty')}
      </div>
    )
  return members.map((m) => {
    const memberPath = [...path, { name: m.name, indexes: [] }]
    const symbol = formatSymbol(memberPath)
    const expandable = m.kind === 'struct'
    const readable = m.kind === 'var' || m.kind === 'array'
    const isOpen = open[m.lid]
    return (
      <div key={m.lid}>
        <button
          className={`flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-[13px] hover:bg-ink-800 ${
            selected === symbol ? 'bg-ink-800 text-sulfur-300' : readable ? 'text-slate-200' : 'text-slate-400'
          }`}
          style={{ paddingLeft: depth * 16 + 4 }}
          disabled={!expandable && !readable}
          title={readable ? symbol : m.kind === 'unsupported' ? t('s7.plus.browser.unsupported') : undefined}
          onClick={() => (expandable ? setOpen((o) => ({ ...o, [m.lid]: !o[m.lid] })) : onSelect(symbol))}
        >
          {expandable ? (
            isOpen ? (
              <Icon icon={faChevronDown} className="size-3.5 shrink-0" />
            ) : (
              <Icon icon={faChevronRight} className="size-3.5 shrink-0" />
            )
          ) : (
            <span className="w-3.5 shrink-0" />
          )}
          <span className="truncate font-mono">{m.name}</span>
          {m.readOnly && <Icon icon={faLock} className="size-3 shrink-0 text-slate-500" />}
          <span className="ml-auto shrink-0 pl-2 font-mono text-[11px] text-slate-500">{typeLabel(m)}</span>
        </button>
        {expandable && isOpen && (
          <Members
            api={api}
            tiRid={m.relationId}
            path={memberPath}
            depth={depth + 1}
            onSelect={onSelect}
            selected={selected}
            onError={onError}
          />
        )}
      </div>
    )
  })
}

/** Arborescence des blocs de données et des variables API de la CPU connectée. */
export default function TagBrowser({ api, connected, onSelect, selected, onError }) {
  const [roots, setRoots] = useState(null)
  const [open, setOpen] = useState({})
  const [loading, setLoading] = useState(false)
  const reportError = useCallback((message) => onError(message), [onError])

  const load = useCallback(
    (refresh = false) => {
      setLoading(true)
      api
        .browse(refresh)
        .then((r) => {
          setRoots(r)
          if (refresh) setOpen({})
        })
        .catch((err) => reportError(err.message))
        .finally(() => setLoading(false))
    },
    [api, reportError]
  )

  useEffect(() => {
    if (connected) load()
    else {
      setRoots(null)
      setOpen({})
    }
  }, [connected, load])

  if (!connected) return <p className="text-sm text-slate-500">{t('s7.plus.browser.hint')}</p>

  const nodes = [
    ...(roots?.blocks ?? []).map((b) => ({
      key: `db${b.number}`,
      label: b.name,
      detail: `DB${b.number}`,
      tiRid: b.tiRid,
      path: [{ name: b.name, indexes: [] }],
      error: b.error
    })),
    ...(roots?.areas ?? []).map((a) => ({
      key: a.key,
      label: t(`s7.plus.areas.${a.key}`),
      detail: t('s7.plus.browser.plcTags'),
      tiRid: a.tiRid,
      path: []
    }))
  ]

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-500">
          {roots ? t('s7.plus.browser.count', { count: roots.blocks.length }) : t('ui.loading')}
        </span>
        <Button size="sm" variant="ghost" disabled={loading} onClick={() => load(true)} title={t('ui.refresh')}>
          <Icon icon={faArrowsRotate} className="size-3.5" />
        </Button>
      </div>
      <div className="max-h-[28rem] overflow-auto pr-1 group-data-resized/card:max-h-none">
        {nodes.map((n) => (
          <div key={n.key}>
            <button
              className="flex w-full items-center gap-1.5 rounded px-1 py-1 text-left text-sm text-slate-100 hover:bg-ink-800 disabled:text-slate-500"
              disabled={!n.tiRid}
              title={n.error ?? undefined}
              onClick={() => setOpen((o) => ({ ...o, [n.key]: !o[n.key] }))}
            >
              {open[n.key] ? (
                <Icon icon={faChevronDown} className="size-3.5" />
              ) : (
                <Icon icon={faChevronRight} className="size-3.5" />
              )}
              <Icon icon={faDatabase} className="size-3.5 text-sulfur-400" />
              <span className="truncate">{n.label}</span>
              <span className="ml-auto pl-2 font-mono text-[11px] text-slate-500">{n.detail}</span>
            </button>
            {open[n.key] && n.tiRid && (
              <Members
                api={api}
                tiRid={n.tiRid}
                path={n.path}
                depth={1}
                onSelect={onSelect}
                selected={selected}
                onError={reportError}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
