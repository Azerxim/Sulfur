/** Composants d'interface partagés par tous les modules (SDK : @azerxim/sulfur-sdk/ui). */

import { Children, Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronDown } from '@fortawesome/free-solid-svg-icons'
import { t } from '../i18n.js'

/** Définition d'icône FontAwesome (`{ prefix, iconName, icon }`, `faServer`…). */
const isIconDefinition = (icon) => typeof icon?.iconName === 'string' && Array.isArray(icon.icon)

/**
 * Icône FontAwesome : `icon` est une définition (`faServer` de @fortawesome/free-solid-svg-icons…),
 * dimensionnée par `className` (`size-4`…). Un composant React recevant `className` (icônes des
 * modules antérieurs, lucide-react…) est aussi accepté.
 */
export function Icon({ icon, ...props }) {
  if (!icon) return null
  if (isIconDefinition(icon)) return <FontAwesomeIcon icon={icon} {...props} />
  const Component = icon
  return <Component {...props} />
}

/** Un seul bouton plein (primary) par écran : les autres actions sont bordées ou discrètes. */
const buttonVariants = {
  primary:
    'bg-sulfur-400 font-semibold text-on-accent hover:brightness-105 disabled:bg-ink-800 disabled:text-slate-500 disabled:brightness-100',
  secondary:
    'border border-ink-800 bg-ink-900 font-medium text-slate-200 hover:border-ink-700 hover:bg-ink-850 disabled:text-slate-600',
  danger: 'bg-red-500/10 font-medium text-red-300 hover:bg-red-500/20 disabled:text-slate-600',
  ghost: 'font-medium text-slate-400 hover:bg-ink-850 hover:text-slate-200 disabled:text-slate-600'
}

export function Button({ variant = 'secondary', size = 'md', className = '', ...props }) {
  const sizes = { sm: 'h-7 px-2.5 text-xs', md: 'h-9 px-3.5 text-sm', icon: 'size-7' }
  return (
    <button
      className={`inline-flex items-center justify-center gap-1.5 rounded-[7px] transition disabled:cursor-not-allowed ${sizes[size]} ${buttonVariants[variant]} ${className}`}
      {...props}
    />
  )
}

/**
 * Valeur texte mémorisée localement sous `key` (ex : onglet sélectionné). Une valeur enregistrée
 * absente de `allowed` est ignorée (sans effet si le stockage est indisponible).
 */
export function useStoredState(key, initial, allowed) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(key)
      return saved !== null && (!allowed || allowed.includes(saved)) ? saved : initial
    } catch {
      return initial
    }
  })
  const update = useCallback(
    (next) => {
      setValue(next)
      try {
        localStorage.setItem(key, next)
      } catch {
        // stockage indisponible : la valeur vaut pour la session
      }
    },
    [key]
  )
  return [value, update]
}

/** État replié d'une section, mémorisé localement par identifiant (sans effet si le stockage est indisponible). */
function useCollapsed(id, initial) {
  const key = id && `sulfur:collapsed:${id}`
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const saved = key && localStorage.getItem(key)
      return saved === null || saved === undefined ? initial : saved === '1'
    } catch {
      return initial
    }
  })
  const toggle = () =>
    setCollapsed((c) => {
      try {
        if (key) localStorage.setItem(key, c ? '0' : '1')
      } catch {
        // stockage indisponible : l'état n'est simplement pas mémorisé
      }
      return !c
    })
  return [collapsed, toggle]
}

/**
 * Valeur JSON mémorisée localement sous `key` (sans `key`, ou si le stockage est indisponible : pour
 * la session). `valid(value)` écarte une valeur enregistrée invalide. `null` efface la valeur.
 */
export function useStoredJson(key, initial, valid = () => true) {
  const [value, setValue] = useState(() => {
    try {
      const saved = key ? JSON.parse(localStorage.getItem(key) ?? 'null') : null
      return saved !== null && valid(saved) ? saved : initial
    } catch {
      return initial
    }
  })
  const update = useCallback(
    (next) => {
      setValue(next ?? initial)
      try {
        if (!key) return
        if (next === null || next === undefined) localStorage.removeItem(key)
        else localStorage.setItem(key, JSON.stringify(next))
      } catch {
        // stockage indisponible : la valeur vaut pour la session
      }
    },
    // `initial` : valeur par défaut fixe d'un composant (tableau littéral recréé à chaque rendu).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]
  )
  return [value, update]
}

/** Hauteur minimale d'une section redimensionnée (px). */
const MIN_CARD_HEIGHT = 80

/**
 * Glissement d'une poignée : `onMove(dx, dy)` à chaque déplacement depuis le point de départ,
 * `onEnd()` au relâchement. Retourne le gestionnaire `onPointerDown` de la poignée.
 */
function useDrag(onStart, onMove, onEnd) {
  const handlers = useRef({})
  handlers.current = { onStart, onMove, onEnd }
  return (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const target = e.currentTarget
    const x0 = e.clientX
    const y0 = e.clientY
    handlers.current.onStart?.()
    target.setPointerCapture?.(e.pointerId)
    const move = (ev) => handlers.current.onMove(ev.clientX - x0, ev.clientY - y0)
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      handlers.current.onEnd?.()
    }
    document.body.style.cursor = getComputedStyle(target).cursor
    document.body.style.userSelect = 'none'
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }
}

/**
 * Section titrée, repliable par un clic sur l'en-tête (`collapsible`, actif par défaut). `id` permet
 * de mémoriser son état (replié, hauteur) entre deux lancements. `fill` : seule section de la page,
 * qui en occupe toute la hauteur (non repliable, contenu en colonne flex qui défile au besoin).
 *
 * `resizable` (actif par défaut, sauf avec `fill`) : la poignée du bas de la section règle sa hauteur
 * (contenu défilant) ; un double-clic sur la poignée lui rend sa hauteur automatique. Un contenu qui
 * limite sa propre hauteur (`max-h-96`…) peut lever cette limite quand la section est redimensionnée
 * avec `group-data-resized/card:max-h-none`.
 */
export function Card({
  id,
  title,
  actions,
  className = '',
  collapsible = true,
  defaultCollapsed = false,
  fill = false,
  resizable = true,
  children
}) {
  const [collapsed, toggle] = useCollapsed(id, defaultCollapsed)
  const canCollapse = collapsible && !fill && !!title
  const isCollapsed = canCollapse && collapsed
  const canResize = resizable && !fill && !isCollapsed
  const [height, setHeight] = useStoredJson(
    id && `sulfur:height:${id}`,
    null,
    (h) => Number.isFinite(h) && h >= MIN_CARD_HEIGHT
  )
  const section = useRef(null)
  const start = useRef(0)
  const [dragged, setDragged] = useState(null)
  const startResize = useDrag(
    () => (start.current = section.current.getBoundingClientRect().height),
    (_dx, dy) => setDragged(Math.max(MIN_CARD_HEIGHT, Math.round(start.current + dy))),
    () =>
      setDragged((h) => {
        if (h !== null) setHeight(h)
        return null
      })
  )
  const shownHeight = canResize ? (dragged ?? height) : null

  return (
    <section
      ref={section}
      data-resized={shownHeight ? '' : undefined}
      style={
        shownHeight ? { height: shownHeight, minHeight: MIN_CARD_HEIGHT, maxHeight: 'none', flex: 'none' } : undefined
      }
      className={`group/card relative flex min-h-0 flex-col rounded-[10px] border border-ink-800 bg-ink-900 ${fill ? 'flex-1' : ''} ${className} ${
        isCollapsed ? 'h-fit min-h-0! flex-none!' : ''
      }`}
    >
      {(title || actions) && (
        <div
          className={`flex min-h-10 items-center justify-between gap-2 px-4 py-1.5 ${isCollapsed ? '' : 'border-b border-ink-800'} ${
            canCollapse ? 'cursor-pointer select-none' : ''
          }`}
          onClick={canCollapse ? toggle : undefined}
        >
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
            {canCollapse && (
              <button
                type="button"
                aria-expanded={!isCollapsed}
                title={isCollapsed ? t('ui.expand') : t('ui.collapse')}
                className="-ml-1 grid size-5 place-items-center rounded text-slate-500 hover:bg-ink-850 hover:text-slate-200"
                onClick={(e) => {
                  e.stopPropagation()
                  toggle()
                }}
              >
                <FontAwesomeIcon
                  icon={faChevronDown}
                  className={`size-4 transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
                />
              </button>
            )}
            {title}
          </h2>
          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            {actions}
          </div>
        </div>
      )}
      {!isCollapsed && (
        <div
          className={`min-h-0 flex-1 p-3.5 ${fill ? 'flex flex-col overflow-auto' : ''} ${shownHeight && !fill ? 'overflow-auto' : ''}`}
        >
          {children}
        </div>
      )}
      {canResize && (
        <div
          role="separator"
          aria-orientation="horizontal"
          title={t('ui.resizeHeight')}
          onPointerDown={startResize}
          onDoubleClick={() => setHeight(null)}
          className="absolute inset-x-3 -bottom-1.5 z-10 flex h-3 cursor-row-resize touch-none items-center justify-center"
        >
          <span className="h-0.5 w-10 rounded-full bg-ink-700 opacity-0 transition-opacity group-hover/card:opacity-100 hover:bg-sulfur-400" />
        </div>
      )}
    </section>
  )
}

/** Largeur minimale d'une colonne de SplitColumns (px). */
const MIN_COLUMN_WIDTH = 160

/**
 * Colonnes côte à côte (sections, liste et détail…) séparées par une poignée qui règle leur largeur.
 * `sizes` : proportions initiales (`[1, 1.4]`) ; `id` : largeurs mémorisées entre deux lancements ;
 * `min` : largeur minimale d'une colonne (px). Un double-clic sur une poignée rend les proportions
 * initiales. `className` s'ajoute à la grille (hauteur, `shrink-0`…).
 */
export function SplitColumns({ id, sizes: initial, min = MIN_COLUMN_WIDTH, className = '', children }) {
  const items = Children.toArray(children).filter(Boolean)
  const defaults = initial?.length === items.length ? initial : items.map(() => 1)
  const [sizes, setSizes] = useStoredJson(
    id && `sulfur:split:${id}`,
    defaults,
    (v) => Array.isArray(v) && v.length === items.length && v.every((n) => Number.isFinite(n) && n > 0)
  )
  const grid = useRef(null)
  const drag = useRef(null)
  const [dragged, setDragged] = useState(null)
  const current = dragged ?? sizes

  /** Glissement de la poignée `i` (entre les colonnes i et i + 1). */
  const begin = (i) => () => {
    const columns = [...grid.current.children].filter((el) => el.dataset.column !== undefined)
    const widths = columns.map((el) => el.getBoundingClientRect().width)
    const total = current.reduce((a, b) => a + b, 0)
    const pixels = widths.reduce((a, b) => a + b, 0) || 1
    drag.current = { i, widths, perPixel: total / pixels, base: current }
  }
  const move = (dx) => {
    const { i, widths, perPixel, base } = drag.current
    // Chaque colonne garde au moins `min` px (la moitié de la place des deux si elle manque).
    const floor = Math.min(min, (widths[i] + widths[i + 1]) / 2)
    const shift = Math.max(floor - widths[i], Math.min(dx, widths[i + 1] - floor))
    const next = [...base]
    next[i] = (widths[i] + shift) * perPixel
    next[i + 1] = (widths[i + 1] - shift) * perPixel
    setDragged(next)
  }
  const end = () =>
    setDragged((next) => {
      if (next) setSizes(next.map((n) => Math.round(n * 1000) / 1000))
      return null
    })
  const dragHandle = useDrag(null, (dx) => drag.current && move(dx), end)

  const template = current.map((n) => `minmax(0, ${n}fr)`).join(' 1rem ')
  return (
    <div ref={grid} className={`grid ${className}`} style={{ gridTemplateColumns: template }}>
      {items.map((item, i) => (
        <Fragment key={item.key ?? i}>
          {i > 0 && (
            <div
              role="separator"
              aria-orientation="vertical"
              title={t('ui.resizeWidth')}
              onPointerDown={(e) => {
                begin(i - 1)()
                dragHandle(e)
              }}
              onDoubleClick={() => setSizes(null)}
              className="group/split flex cursor-col-resize touch-none justify-center"
            >
              <span className="w-0.5 rounded-full bg-transparent transition-colors group-hover/split:bg-ink-700 hover:bg-sulfur-400" />
            </div>
          )}
          <div data-column="" className="flex min-h-0 min-w-0 flex-col [&>*]:flex-1">
            {item}
          </div>
        </Fragment>
      ))}
    </div>
  )
}

const inputClass =
  'h-9 w-full rounded-md border border-ink-800 bg-ink-950 px-3 text-sm text-slate-100 transition-colors placeholder:text-slate-600 hover:border-ink-700 focus:border-sulfur-400 focus:ring-2 focus:ring-sulfur-400/20 focus:outline-none disabled:opacity-50'

export function Input({ className = '', ...props }) {
  return <input className={`${inputClass} ${className}`} {...props} />
}

/** Champ texte qui ne valide qu'à la sortie du champ ou sur Entrée (Échap annule). */
export function CommitInput({ value, onCommit, className = '', ...props }) {
  const [draft, setDraft] = useState(String(value))
  const [editing, setEditing] = useState(false)
  // Ne pas écraser la saisie en cours quand la valeur change (ex : valeur en direct).
  useEffect(() => {
    if (!editing) setDraft(String(value))
  }, [value, editing])
  const commit = () => {
    setEditing(false)
    if (draft !== String(value)) onCommit(draft)
  }
  return (
    <Input
      {...props}
      className={className}
      value={draft}
      onFocus={() => setEditing(true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setDraft(String(value))
      }}
    />
  )
}

export function Select({ className = '', children, ...props }) {
  return (
    <select className={`${inputClass} ${className}`} {...props}>
      {children}
    </select>
  )
}

export function Field({ label, children, className = '' }) {
  return (
    <label className={`flex flex-col gap-1.5 ${className}`}>
      <span className="text-xs text-slate-400">{label}</span>
      {children}
    </label>
  )
}

/** Point d'état : plein quand c'est en marche, creux à l'arrêt (lisible sans la couleur). */
export function StatusDot({ on, label }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-slate-400">
      <span
        className={`size-2 shrink-0 rounded-full ${
          on ? 'bg-emerald-400 ring-3 ring-emerald-400/15' : 'border-[1.5px] border-slate-600'
        }`}
      />
      {label}
    </span>
  )
}

export function ErrorBanner({ error, onClose }) {
  if (!error) return null
  return (
    <div className="flex items-start justify-between gap-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
      <span className="break-all">{error}</span>
      {onClose && (
        <button onClick={onClose} title={t('ui.close')} className="text-red-300/70 hover:text-red-200">
          ✕
        </button>
      )}
    </div>
  )
}

/**
 * Onglets. `variant` : `segmented` (par défaut, sélecteur compact dans le contenu) ou `bar` (barre
 * pleine largeur soulignée, collée sous l'en-tête de la page : voir TabbedPage).
 */
export function Tabs({ tabs, value, onChange, variant = 'segmented', actions }) {
  if (variant === 'bar') {
    return (
      <div className="page-tabs sticky top-0 z-10 flex shrink-0 items-center border-b border-ink-800 bg-ink-900 px-1">
        <div role="tablist" className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={value === tab.id}
              onClick={() => onChange(tab.id)}
              className={`flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-sm transition-colors ${
                value === tab.id
                  ? 'border-sulfur-400 font-medium text-slate-100'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon icon={tab.icon} className={`size-4 ${value === tab.id ? 'text-sulfur-400' : ''}`} />
              {tab.label}
              {tab.badge}
            </button>
          ))}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1 pl-2">{actions}</div>}
      </div>
    )
  }
  return (
    <div className="flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-lg border border-ink-800 bg-ink-950 p-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          aria-pressed={value === tab.id}
          className={`flex shrink-0 items-center gap-2 rounded-md px-3.5 py-1.5 text-sm transition-colors ${
            value === tab.id
              ? 'bg-ink-850 font-medium text-slate-100 shadow-sm'
              : 'text-slate-400 hover:bg-ink-900 hover:text-slate-200'
          }`}
        >
          <Icon icon={tab.icon} className="size-4" />
          {tab.label}
          {tab.badge}
        </button>
      ))}
    </div>
  )
}

/**
 * Page de module à onglets : barre d'onglets pleine largeur sous l'en-tête (toujours visible au
 * défilement, `actions` à droite), puis le contenu avec les marges standard. `className` complète
 * le conteneur du contenu.
 */
export function TabbedPage({ tabs, value, onChange, actions, className = '', children }) {
  return (
    <div className="flex h-full flex-col">
      <Tabs variant="bar" tabs={tabs} value={value} onChange={onChange} actions={actions} />
      <div className={`flex min-h-0 flex-1 flex-col gap-3 p-4 ${className}`}>{children}</div>
    </div>
  )
}

export function Checkbox({ label, className = '', ...props }) {
  return (
    <label className={`inline-flex items-center gap-2 text-sm text-slate-300 has-disabled:opacity-50 ${className}`}>
      <input type="checkbox" className="size-4 accent-sulfur-400" {...props} />
      {label}
    </label>
  )
}

/** Fenêtre modale simple (fermeture par Échap ou clic sur le fond). */
export function Modal({ title, onClose, actions, children, className = 'max-w-4xl' }) {
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-6 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div
        className={`flex max-h-full w-full flex-col rounded-xl border border-ink-800 bg-ink-900 shadow-2xl ${className}`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-ink-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
          <div className="flex items-center gap-2">
            {actions}
            <button onClick={onClose} title={t('ui.close')} className="text-slate-500 hover:text-slate-200" autoFocus>
              ✕
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4">{children}</div>
      </div>
    </div>
  )
}
