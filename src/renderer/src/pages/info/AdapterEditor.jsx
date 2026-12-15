import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCheck, faPlus, faSpinner, faTriangleExclamation, faXmark } from '@fortawesome/free-solid-svg-icons'
import { Button, Checkbox, Field, Input, Tabs } from '@azerxim/sulfur-sdk/ui'
import { normalizeAdapterConfig, prefixToMask } from '@shared/network'
import { useI18n } from '../../preferences'

/** Formulaire prérempli avec la configuration actuelle d'une carte. */
function initialForm(adapter) {
  // Adresses fixes proposées : celles de la carte (y compris celle reçue du DHCP), sauf APIPA.
  const addresses = (adapter.addresses ?? [])
    .filter((a) => a.origin !== 'WellKnown')
    .map((a) => ({ address: a.address, mask: prefixToMask(a.prefix) }))
  return {
    enabled: adapter.enabled !== false,
    dhcp: adapter.dhcp ?? true,
    addresses: addresses.length ? addresses : [{ address: '', mask: '255.255.255.0' }],
    gateway: adapter.gateways?.[0] ?? '',
    dnsAuto: adapter.dnsAuto ?? true,
    dns: (adapter.dnsServers ?? []).join(', ')
  }
}

/**
 * Modification des paramètres d'une carte réseau : activation, DHCP ou adresses fixes (plusieurs
 * possibles), passerelle et serveurs DNS. Appliquée après confirmation ; `onApplied(adapters)`
 * reçoit les cartes relues.
 */
export default function AdapterEditor({ adapter, onCancel, onApplied }) {
  const { t } = useI18n()
  const [form, setForm] = useState(() => initialForm(adapter))
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const update = (patch) => setForm((f) => ({ ...f, ...patch }))
  const setAddress = (k, patch) =>
    update({ addresses: form.addresses.map((a, n) => (n === k ? { ...a, ...patch } : a)) })

  // Toute modification demande une nouvelle confirmation ; confirmation abandonnée après 4 s.
  useEffect(() => setArmed(false), [form])
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(timer)
  }, [armed])

  const config = { index: adapter.index, name: adapter.name, ...form }
  let problem = null
  try {
    normalizeAdapterConfig(config)
  } catch (err) {
    problem = err.message
  }

  const apply = async () => {
    if (problem || busy) return
    if (!armed) return setArmed(true)
    setArmed(false)
    setBusy(true)
    setError(null)
    try {
      onApplied(await window.sulfur.invoke('system:configureAdapter', config))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 border-t border-ink-800 bg-ink-950/40 p-3">
      <Checkbox
        label={t('info.adapters.enabled')}
        checked={form.enabled}
        onChange={(e) => update({ enabled: e.target.checked })}
      />

      {!form.enabled ? (
        <p className="text-xs text-slate-500">{t('info.adapters.disabledHint')}</p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-slate-300">{t('info.adapters.ipv4')}</span>
            <Tabs
              value={form.dhcp ? 'dhcp' : 'static'}
              onChange={(mode) => update({ dhcp: mode === 'dhcp' })}
              tabs={[
                { id: 'dhcp', label: t('info.adapters.modes.dhcp') },
                { id: 'static', label: t('info.adapters.modes.static') }
              ]}
            />
            {!form.dhcp && (
              <div className="flex flex-col gap-2">
                {form.addresses.map((a, k) => (
                  <div key={k} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
                    <Field label={k === 0 ? t('info.adapters.address') : undefined}>
                      <Input
                        className="font-mono"
                        value={a.address}
                        placeholder="192.168.0.10"
                        onChange={(e) => setAddress(k, { address: e.target.value })}
                      />
                    </Field>
                    <Field label={k === 0 ? t('info.adapters.mask') : undefined}>
                      <Input
                        className="font-mono"
                        value={a.mask}
                        placeholder="255.255.255.0"
                        onChange={(e) => setAddress(k, { mask: e.target.value })}
                      />
                    </Field>
                    <Button
                      variant="ghost"
                      size="icon"
                      title={t('info.adapters.removeAddress')}
                      disabled={form.addresses.length === 1}
                      onClick={() => update({ addresses: form.addresses.filter((_, n) => n !== k) })}
                    >
                      <FontAwesomeIcon icon={faXmark} className="size-3.5" />
                    </Button>
                  </div>
                ))}
                <div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => update({ addresses: [...form.addresses, { address: '', mask: '255.255.255.0' }] })}
                  >
                    <FontAwesomeIcon icon={faPlus} className="size-3" /> {t('info.adapters.addAddress')}
                  </Button>
                </div>
                <Field label={t('info.adapters.gateway')} className="max-w-[calc(50%-0.75rem)]">
                  <Input
                    className="font-mono"
                    value={form.gateway}
                    placeholder="192.168.0.1"
                    onChange={(e) => update({ gateway: e.target.value })}
                  />
                </Field>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-slate-300">{t('info.adapters.dnsServers')}</span>
            <Tabs
              value={form.dnsAuto ? 'auto' : 'manual'}
              onChange={(mode) => update({ dnsAuto: mode === 'auto' })}
              tabs={[
                { id: 'auto', label: t('info.adapters.dnsModes.auto') },
                { id: 'manual', label: t('info.adapters.dnsModes.manual') }
              ]}
            />
            {!form.dnsAuto && (
              <Input
                className="font-mono"
                value={form.dns}
                placeholder={t('info.adapters.dnsPlaceholder')}
                aria-label={t('info.adapters.dnsServers')}
                onChange={(e) => update({ dns: e.target.value })}
              />
            )}
            {!form.dhcp && form.dnsAuto && <p className="text-xs text-slate-500">{t('info.adapters.noDnsHint')}</p>}
          </div>
        </>
      )}

      <div
        className={`flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 ${
          armed ? 'border-red-500/40 bg-red-500/5' : 'border-ink-800'
        }`}
      >
        <span
          className={`flex min-w-0 flex-1 items-start gap-1.5 text-xs ${
            error || problem ? 'text-red-300' : 'text-amber-300/80'
          }`}
        >
          <FontAwesomeIcon icon={faTriangleExclamation} className="mt-0.5 size-3 shrink-0" />
          <span>{error ?? problem ?? t('info.adapters.warning')}</span>
        </span>
        <Button variant="ghost" disabled={busy} onClick={onCancel}>
          {t('info.adapters.cancel')}
        </Button>
        <Button variant={armed ? 'danger' : 'primary'} disabled={!!problem || busy} onClick={apply}>
          <FontAwesomeIcon icon={busy ? faSpinner : faCheck} className={`size-3.5 ${busy ? 'animate-spin' : ''}`} />{' '}
          {armed ? t('info.adapters.confirm') : t('info.adapters.apply')}
        </Button>
      </div>
    </div>
  )
}
