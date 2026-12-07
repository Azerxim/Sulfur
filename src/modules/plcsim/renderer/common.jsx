import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowsRotate } from '@fortawesome/free-solid-svg-icons'
import { getLocale } from '@azerxim/sulfur-sdk'
import { Button, Checkbox, Select } from '@azerxim/sulfur-sdk/ui'
import { t } from '../shared/i18n'

/** Valeur lue, pour l'affichage. */
export const formatValue = (v) => {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'number' && !Number.isInteger(v)) return Number(v.toPrecision(7)).toString()
  return String(v)
}

/** Choix de l'instance (en-tête des cartes) ; masqué s'il n'y en a qu'une. */
export function InstanceSelect({ status, instance, onSelect }) {
  if (!status.connected || (status.instances ?? []).length < 2) return null
  return (
    <Select
      className="h-7! w-64 text-xs"
      value={instance?.ref ?? ''}
      title={t('plcsim.watches.instance')}
      onChange={(e) => onSelect(e.target.value)}
    >
      {status.instances.map((i) => (
        <option key={`${i.connection}:${i.id}`} value={i.ref}>
          {i.ref} · {t(`plcsim.states.${i.state}`, null, i.state)}
        </option>
      ))}
    </Select>
  )
}

/** Lecture de la table des variables partagée (voir `useTagTable`). */
export function TagTableBar({ tagTable, running, children }) {
  const { table, loading, load, hmiOnly, setHmiOnly } = tagTable
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Button variant={table ? 'secondary' : 'primary'} disabled={loading || !running} onClick={load}>
        <FontAwesomeIcon icon={faArrowsRotate} className={`size-4 ${loading ? 'animate-spin' : ''}`} />{' '}
        {table ? t('plcsim.variables.reload') : t('plcsim.variables.load')}
      </Button>
      <Checkbox
        className="mb-2"
        label={t('plcsim.variables.hmiOnly')}
        checked={hmiOnly}
        onChange={(e) => setHmiOnly(e.target.checked)}
      />
      {table && (
        <span className="mb-2 text-xs text-slate-500" title={new Date(table.time).toLocaleString(getLocale())}>
          {t(table.truncated ? 'plcsim.variables.loadedTruncated' : 'plcsim.variables.loaded', {
            count: table.tags.length
          })}
        </span>
      )}
      {children}
    </div>
  )
}
