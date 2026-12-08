import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { Button } from '@azerxim/sulfur-sdk/ui'
import { t } from '../shared/i18n'

/**
 * Bouton « copier dans le presse-papiers » : `text` (ou le texte retourné par `text()`) est copié,
 * l'icône devient une coche un instant. `label` : libellé affiché à côté de l'icône (facultatif).
 */
export default function CopyButton({ text, label, title, className = '', size = 'icon' }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])
  const copy = (e) => {
    e.stopPropagation()
    const value = typeof text === 'function' ? text() : text
    navigator.clipboard
      .writeText(String(value ?? ''))
      .then(() => setCopied(true))
      .catch(() => {})
  }
  const hint = copied ? t('opcua.client.copied') : (title ?? t('ui.copy'))
  return (
    <Button
      variant="ghost"
      size={label ? 'sm' : size}
      className={className}
      title={hint}
      aria-label={hint}
      onClick={copy}
    >
      <FontAwesomeIcon icon={copied ? faCheck : faCopy} className={`size-3.5 ${copied ? 'text-emerald-400' : ''}`} />
      {label}
    </Button>
  )
}
