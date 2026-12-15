import { Children, useEffect, useState } from 'react'
import { faCopy } from '@fortawesome/free-solid-svg-icons'
import { Button, Icon, SplitColumns } from '@azerxim/sulfur-sdk/ui'
import { copy, formatThumbprint } from './format.js'
import { t } from '../../shared/i18n'

/** État RUN / STOP de la CPU. */
export function CpuBadge({ state }) {
  if (!state) return null
  const style =
    state === 'run'
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
      : state === 'stop'
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
        : 'border-ink-700 bg-ink-900 text-slate-400'
  return (
    <span className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase ${style}`}>
      {t(`s7.plus.cpu.${state}`)}
    </span>
  )
}

/** Bouton qui demande une confirmation (second clic) avant d'agir. */
export function ConfirmButton({ onConfirm, children, confirmLabel, ...props }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(timer)
  }, [armed])
  return (
    <Button
      {...props}
      variant={armed ? 'danger' : props.variant}
      onClick={() => {
        if (!armed) return setArmed(true)
        setArmed(false)
        onConfirm()
      }}
    >
      {armed ? confirmLabel : children}
    </Button>
  )
}

/** Empreinte de certificat lisible, avec copie. */
export function Thumbprint({ value }) {
  if (!value) return <span className="text-slate-500">—</span>
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="font-mono text-[12px] break-all text-slate-300 select-text">{formatThumbprint(value)}</span>
      <Button variant="ghost" size="icon" title={t('ui.copy')} onClick={() => copy(value)}>
        <Icon icon={faCopy} className="size-3.5" />
      </Button>
    </span>
  )
}

/**
 * Colonnes côte à côte à largeurs réglables (SplitColumns du SDK, fourni par Sulfur 0.8 et
 * suivants) ; grille fixe aux mêmes proportions avec une version antérieure de Sulfur.
 */
export function Columns({ id, sizes, className = '', children }) {
  if (SplitColumns) {
    return (
      <SplitColumns id={id} sizes={sizes} className={className}>
        {children}
      </SplitColumns>
    )
  }
  const items = Children.toArray(children).filter(Boolean)
  const template = (sizes?.length === items.length ? sizes : items.map(() => 1)).map((n) => `minmax(0, ${n}fr)`)
  return (
    <div className={`grid gap-4 ${className}`} style={{ gridTemplateColumns: template.join(' ') }}>
      {items}
    </div>
  )
}
