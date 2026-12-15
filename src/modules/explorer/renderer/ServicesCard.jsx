import { Card, Checkbox, Field, Input } from '@azerxim/sulfur-sdk/ui'
import { DEFAULT_SCAN, SERVICE_GROUPS, SERVICES } from '../shared/constants'
import { t } from '../shared/i18n'

/** Services recherchés (activés, ports) et réglages de la recherche et de l'identification. */
export default function ServicesCard({ config, setConfig, disabled }) {
  const setService = (id, patch) =>
    setConfig((c) => ({
      ...c,
      services: { ...c.services, [id]: { ...DEFAULT_SCAN.services[id], ...c.services?.[id], ...patch } }
    }))
  const set = (key) => (e) => setConfig((c) => ({ ...c, [key]: e.target.value }))
  const enabledCount = SERVICES.filter((s) => config.services?.[s.id]?.enabled).length

  return (
    <Card
      id="explorer.services"
      title={t('explorer.services.title', { count: enabledCount, total: SERVICES.length })}
      className="shrink-0"
      defaultCollapsed
    >
      <fieldset disabled={disabled} className="flex flex-col gap-4">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-4">
          {SERVICE_GROUPS.map((group) => {
            const services = SERVICES.filter((s) => s.group === group)
            const all = services.every((s) => config.services?.[s.id]?.enabled)
            return (
              <div key={group} className="flex flex-col gap-1.5">
                <Checkbox
                  className="text-xs font-semibold tracking-wide text-slate-400 uppercase"
                  label={t(`explorer.groups.${group}`)}
                  checked={all}
                  onChange={() => services.forEach((s) => setService(s.id, { enabled: !all }))}
                />
                {services.map((s) => {
                  const value = config.services?.[s.id] ?? DEFAULT_SCAN.services[s.id]
                  return (
                    <div key={s.id} className="grid grid-cols-[1fr_7.5rem] items-center gap-2">
                      <Checkbox
                        label={
                          <span>
                            {s.label}
                            <span className="ml-1.5 text-[11px] text-slate-500 uppercase">{s.transport}</span>
                          </span>
                        }
                        checked={!!value.enabled}
                        onChange={(e) => setService(s.id, { enabled: e.target.checked })}
                      />
                      <Input
                        className="h-7 font-mono text-xs"
                        value={value.ports}
                        title={t('explorer.services.ports')}
                        disabled={!value.enabled}
                        onChange={(e) => setService(s.id, { ports: e.target.value })}
                      />
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] items-end gap-3 border-t border-ink-800 pt-3">
          <Field label={t('explorer.options.timeout')}>
            <Input type="number" min={100} max={10000} step={100} value={config.timeout} onChange={set('timeout')} />
          </Field>
          <Field label={t('explorer.options.concurrency')}>
            <Input type="number" min={1} max={512} value={config.concurrency} onChange={set('concurrency')} />
          </Field>
          <Field label={t('explorer.options.modbusUnitIds')}>
            <Input className="font-mono" value={config.modbusUnitIds} onChange={set('modbusUnitIds')} />
          </Field>
          <Field label={t('explorer.options.s7Slots')}>
            <Input className="font-mono" value={config.s7Slots} onChange={set('s7Slots')} />
          </Field>
          <Field label={t('explorer.options.snmpCommunities')}>
            <Input className="font-mono" value={config.snmpCommunities} onChange={set('snmpCommunities')} />
          </Field>
          <Checkbox
            className="pb-1.5"
            label={t('explorer.options.resolveNames')}
            checked={config.resolveNames !== false}
            onChange={(e) => setConfig((c) => ({ ...c, resolveNames: e.target.checked }))}
          />
        </div>
        <p className="text-xs text-slate-500">{t('explorer.options.hint')}</p>
      </fieldset>
    </Card>
  )
}
