import { formatTime as sdkFormatTime } from '@azerxim/sulfur-sdk'

/** Valeur affichée : nombres à 7 chiffres significatifs, tableaux entre crochets. */
export function formatValue(v) {
  if (v === null || v === undefined) return '—'
  if (Array.isArray(v)) return `[${v.map(formatValue).join(', ')}]`
  if (typeof v === 'number' && !Number.isInteger(v)) return Number(v.toPrecision(7)).toString()
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/** Heure hh:mm:ss.mmm d'un horodatage ISO. */
export const formatTime = (iso) => (iso ? `${sdkFormatTime(iso)}.${iso.slice(20, 23)}` : '—')

/** Empreinte en groupes de 4 caractères, pour la lecture. */
export const formatThumbprint = (hex) => (hex ? hex.match(/.{1,4}/g).join(' ') : '—')

export const copy = (text) => navigator.clipboard?.writeText(text).catch(() => {})
