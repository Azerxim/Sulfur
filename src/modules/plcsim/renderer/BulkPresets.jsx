import { useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faFloppyDisk, faTrashCan } from '@fortawesome/free-solid-svg-icons'
import { Button, Input, Select, usePersistentState } from '@azerxim/sulfur-sdk/ui'
import { t } from '../shared/i18n'

/** Champs d'une modification groupée conservés dans un préréglage. */
export const PRESET_FIELDS = ['pattern', 'caseSensitive', 'dataType', 'operation', 'value']

/**
 * Préréglages des modifications groupées : expression, type, opération et valeur enregistrés sous
 * un nom (conservés avec la configuration du module), rechargés d'un clic.
 */
export default function BulkPresets({ form, onLoad }) {
  const [presets, setPresets] = usePersistentState('plcsim', 'bulkPresets', [])
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const current = presets.find((p) => p.id === selected)

  const load = (id) => {
    setSelected(id)
    const preset = presets.find((p) => p.id === id)
    if (!preset) return
    setName(preset.name)
    onLoad(Object.fromEntries(PRESET_FIELDS.map((k) => [k, preset[k]]).filter(([, v]) => v !== undefined)))
  }

  // Un préréglage du même nom est remplacé.
  const save = () => {
    const clean = name.trim()
    if (!clean) return
    const existing = presets.find((p) => p.name.toLowerCase() === clean.toLowerCase())
    const preset = {
      id: existing?.id ?? `preset-${Date.now().toString(36)}`,
      name: clean,
      ...Object.fromEntries(PRESET_FIELDS.map((k) => [k, form[k]]))
    }
    setPresets((list) =>
      existing
        ? list.map((p) => (p.id === preset.id ? preset : p))
        : [...list, preset].sort((a, b) => a.name.localeCompare(b.name))
    )
    setSelected(preset.id)
  }

  const remove = () => {
    setPresets((list) => list.filter((p) => p.id !== selected))
    setSelected('')
    setName('')
  }

  return (
    <div className="flex flex-nowrap items-center gap-2">
      <Select className="h-8! w-48 text-xs" value={selected} onChange={(e) => load(e.target.value)}>
        <option value="">{presets.length ? t('plcsim.presets.choose') : t('plcsim.presets.none')}</option>
        {presets.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      <Input
        className="h-8! w-40 text-xs"
        value={name}
        placeholder={t('plcsim.presets.name')}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />
      <Button
        size="sm"
        disabled={!name.trim() || !form.pattern?.trim()}
        onClick={save}
        title={t('plcsim.presets.saveHint')}
      >
        <FontAwesomeIcon icon={faFloppyDisk} className="size-3.5" /> {t('plcsim.presets.save')}
      </Button>
      <Button size="sm" variant="ghost" disabled={!current} onClick={remove} title={t('plcsim.presets.delete')}>
        <FontAwesomeIcon icon={faTrashCan} className="size-3.5" />
      </Button>
    </div>
  )
}
