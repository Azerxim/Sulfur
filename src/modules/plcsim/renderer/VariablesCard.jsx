import { useMemo, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faEye, faList, faMagnifyingGlass, faSitemap } from '@fortawesome/free-solid-svg-icons'
import { Button, Card, ErrorBanner, Field, Input, Select, Tabs, usePersistentState } from '@azerxim/sulfur-sdk/ui'
import { ADDRESS_TYPES } from '../shared/constants'
import { plcsimApi } from './api'
import { InstanceSelect, TagTableBar } from './common'
import TagTree, { tagAddress } from './TagTree'
import { t } from '../shared/i18n'

/** Variables affichées au plus dans la liste (le filtre permet d'atteindre les autres). */
const MAX_SHOWN = 300

/**
 * Variables de l'instance choisie : table des variables du programme (chargé depuis TIA Portal),
 * en liste filtrée ou en arborescence (blocs, structures, tableaux), ou adresse d'entrée, de sortie
 * ou de mémento. « Surveiller » ajoute la variable aux surveillances.
 */
export default function VariablesCard({ status, instance, onSelect, tagTable }) {
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [form, setForm] = usePersistentState('plcsim', 'addressWatch', {
    address: 'I0.0',
    dataType: 'Bool',
    label: '',
    view: 'list'
  })
  const connected = status.connected
  const running = instance && instance.state !== 'Off'
  const tags = tagTable.tags

  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      return await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const filtered = useMemo(() => {
    if (!tags) return []
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
    return words.length ? tags.filter((tag) => words.every((w) => tag.name.toLowerCase().includes(w))) : tags
  }, [tags, filter])
  const shown = filtered.slice(0, MAX_SHOWN)

  const watchTag = (tag) =>
    run(() =>
      plcsimApi.addWatch({
        instance: instance.ref,
        kind: 'tag',
        name: tag.name,
        type: tag.type,
        dataType: tag.dataType
      })
    )

  const watchAddress = () =>
    run(() =>
      plcsimApi.addWatch({
        instance: instance.ref,
        kind: 'address',
        address: form.address,
        dataType: form.dataType,
        label: form.label.trim()
      })
    )

  const watchButton = (tag) => (
    <Button size="sm" variant="ghost" disabled={busy} onClick={() => watchTag(tag)}>
      <FontAwesomeIcon icon={faEye} className="size-3.5" /> {t('plcsim.variables.watch')}
    </Button>
  )

  return (
    <Card
      id="plcsim.variables"
      title={instance ? t('plcsim.variables.title', { name: instance.ref }) : t('plcsim.variables.titleNone')}
      className="shrink-0"
      actions={<InstanceSelect status={status} instance={instance} onSelect={onSelect} />}
    >
      {!connected || !instance ? (
        <p className="text-sm text-slate-500">{t('plcsim.variables.noInstance')}</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[1fr_1fr_1.2fr_auto] items-end gap-3">
            <Field label={t('plcsim.variables.address')}>
              <Input
                className="font-mono"
                value={form.address}
                placeholder="I0.0, QW2, MD10"
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              />
            </Field>
            <Field label={t('ui.type')}>
              <Select value={form.dataType} onChange={(e) => setForm((f) => ({ ...f, dataType: e.target.value }))}>
                {ADDRESS_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('plcsim.variables.label')}>
              <Input
                value={form.label}
                placeholder={t('plcsim.variables.labelPlaceholder')}
                onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
              />
            </Field>
            <Button disabled={busy} onClick={watchAddress}>
              <FontAwesomeIcon icon={faEye} className="size-4" /> {t('plcsim.variables.watch')}
            </Button>
          </div>
          <p className="text-xs text-slate-500">{t('plcsim.variables.addressHint')}</p>

          <TagTableBar tagTable={tagTable} running={running}>
            {tags && (
              <div className="ml-auto flex items-end gap-2">
                <Tabs
                  value={form.view}
                  onChange={(view) => setForm((f) => ({ ...f, view }))}
                  tabs={[
                    { id: 'list', label: t('plcsim.variables.views.list'), icon: faList },
                    { id: 'tree', label: t('plcsim.variables.views.tree'), icon: faSitemap }
                  ]}
                />
                <div className="relative w-64">
                  <FontAwesomeIcon
                    icon={faMagnifyingGlass}
                    className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-slate-500"
                  />
                  <Input
                    className="pl-8"
                    value={filter}
                    placeholder={t('plcsim.variables.filter')}
                    onChange={(e) => setFilter(e.target.value)}
                  />
                </div>
              </div>
            )}
          </TagTableBar>
          {!running && <p className="text-xs text-slate-500">{t('plcsim.variables.needsPower')}</p>}

          {tags &&
            (!tags.length ? (
              <p className="text-sm text-slate-500">{t('plcsim.variables.empty')}</p>
            ) : form.view === 'tree' ? (
              <TagTree tags={filtered} renderActions={watchButton} />
            ) : (
              <div className="max-h-96 group-data-resized/card:max-h-none overflow-auto rounded-md border border-ink-800">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-ink-900 text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">{t('ui.name')}</th>
                      <th className="px-3 py-1.5 font-medium">{t('ui.type')}</th>
                      <th className="px-3 py-1.5 font-medium">{t('plcsim.variables.location')}</th>
                      <th>
                        <span className="sr-only">{t('plcsim.instances.actions')}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((tag) => (
                      <tr key={tag.name} className="border-t border-ink-800">
                        <td className="px-3 py-1 font-mono text-[13px] text-slate-200 select-text">{tag.name}</td>
                        <td className="px-3 py-1 text-xs text-slate-400">{tag.dataType}</td>
                        <td className="px-3 py-1 font-mono text-xs text-slate-500">{tagAddress(tag)}</td>
                        <td className="px-2 py-1 text-right">{watchButton(tag)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filtered.length > MAX_SHOWN && (
                  <p className="px-3 py-2 text-xs text-slate-500">
                    {t('plcsim.variables.truncated', { count: MAX_SHOWN, total: filtered.length })}
                  </p>
                )}
              </div>
            ))}
          <ErrorBanner
            error={error ?? tagTable.error}
            onClose={() => (error ? setError(null) : tagTable.clearError())}
          />
        </div>
      )}
    </Card>
  )
}
