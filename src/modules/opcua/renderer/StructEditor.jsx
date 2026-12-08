import { Input } from '@azerxim/sulfur-sdk/ui'

/** Valeur structurée : objet (structure) ou tableau contenant des objets (tableau de structures). */
export const isStructured = (value) =>
  value !== null &&
  typeof value === 'object' &&
  (!Array.isArray(value) || value.some((item) => item !== null && typeof item === 'object'))

/**
 * Champ d'une valeur de base : case à cocher, nombre ou texte, selon `kind` (type de la valeur lue :
 * il ne change pas pendant la saisie d'un nombre incomplet, « - » ou « 1. »).
 */
function LeafInput({ value, kind, onChange, disabled, label }) {
  if (kind === 'boolean') {
    return (
      <input
        type="checkbox"
        aria-label={label}
        className="size-4 accent-sulfur-400"
        checked={!!value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    )
  }
  if (kind === 'number') {
    return (
      <Input
        inputMode="decimal"
        aria-label={label}
        className="h-8 font-mono"
        value={String(value ?? '')}
        disabled={disabled}
        // Saisie incomplète gardée en texte : refusée à l'écriture si elle reste invalide.
        onChange={(e) => {
          const text = e.target.value
          const n = Number(text)
          onChange(text.trim() !== '' && Number.isFinite(n) ? n : text)
        }}
      />
    )
  }
  return (
    <Input
      aria-label={label}
      className="h-8 font-mono"
      value={value === null || value === undefined ? '' : String(value)}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

/**
 * Éditeur champ par champ d'une valeur structurée lue sur un serveur OPC UA : structures imbriquées,
 * tableaux et valeurs de base. La forme de la valeur (champs, types) est celle de la valeur lue.
 */
export default function StructEditor({ value, shape = value, onChange, disabled = false, depth = 0 }) {
  const entries = Array.isArray(value) ? value.map((item, i) => [`[${i}]`, item, i]) : Object.entries(value ?? {})
  const set = (key, next) =>
    onChange(Array.isArray(value) ? value.map((item, i) => (i === key ? next : item)) : { ...value, [key]: next })
  return (
    <div className={`flex flex-col gap-1 ${depth ? 'border-l border-ink-700 pl-3' : ''}`}>
      {entries.map(([label, item, index]) => {
        const key = Array.isArray(value) ? index : label
        const model = Array.isArray(shape) ? shape[index] : shape?.[label]
        const nested = model !== null && typeof model === 'object'
        return nested ? (
          <div key={label} className="flex flex-col gap-1">
            <span className="font-mono text-xs text-slate-400">{label}</span>
            <StructEditor
              value={item}
              shape={model}
              disabled={disabled}
              depth={depth + 1}
              onChange={(next) => set(key, next)}
            />
          </div>
        ) : (
          <label key={label} className="grid grid-cols-[minmax(6rem,12rem)_1fr] items-center gap-3 text-sm">
            <span className="truncate font-mono text-xs text-slate-400" title={label}>
              {label}
            </span>
            <LeafInput
              value={item}
              kind={typeof model}
              label={label}
              disabled={disabled}
              onChange={(next) => set(key, next)}
            />
          </label>
        )
      })}
    </div>
  )
}
