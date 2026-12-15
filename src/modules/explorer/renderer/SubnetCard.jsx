import { Fragment } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCrosshairs } from '@fortawesome/free-solid-svg-icons'
import { netmaskOf } from '@azerxim/sulfur-sdk'
import { Button, Card, Field, Input, Select, usePersistentState } from '@azerxim/sulfur-sdk/ui'
import { MAX_HOSTS } from '../shared/constants'
import { calculateSubnet } from '../shared/subnet'
import { t } from '../shared/i18n'

const DEFAULT_SUBNET = { address: '192.168.1.10', prefix: 24 }
const PREFIXES = Array.from({ length: 33 }, (_, n) => 32 - n)
const formatNumber = (n) => n.toLocaleString()

/** Écriture binaire : bits du réseau en couleur, bits des hôtes estompés. */
function Bits({ value, prefix }) {
  // Position du dernier bit de réseau dans le texte (points de séparation compris).
  const cut = prefix + Math.floor(Math.max(prefix - 1, 0) / 8)
  return (
    <span className="font-mono text-xs select-text">
      <span className="text-sulfur-300">{value.slice(0, cut)}</span>
      <span className="text-slate-500">{value.slice(cut)}</span>
    </span>
  )
}

/**
 * Calculateur de sous-réseau IPv4 : adresse et masque (saisie « a.b.c.d/nn » acceptée) → réseau,
 * diffusion, masques, plage d'hôtes, nombres, type, écritures binaires. Un sous-réseau privé peut
 * devenir la cible de la recherche.
 */
export default function SubnetCard({ onUseTarget, disabled }) {
  const [state, setState] = usePersistentState('explorer', 'subnet', DEFAULT_SUBNET)
  const result = calculateSubnet(state.address, Number(state.prefix))

  // « 192.168.1.10/24 » collé ou saisi dans l'adresse : préfixe repris dans le masque.
  const setAddress = (value) => {
    const cidr = value.trim().match(/^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/)
    if (cidr && Number(cidr[2]) <= 32) setState({ address: cidr[1], prefix: Number(cidr[2]) })
    else setState((s) => ({ ...s, address: value }))
  }

  const rows = result && [
    ['network', result.cidr],
    ['netmask', result.netmask],
    ['wildcard', result.wildcard],
    ['broadcast', result.broadcast ?? t('explorer.subnet.none')],
    ['range', result.hosts > 1 ? t('explorer.subnet.rangeValue', result) : result.first],
    ['total', formatNumber(result.total)],
    ['hosts', formatNumber(result.hosts)],
    ['type', `${t(`explorer.subnet.types.${result.type}`)} · ${t('explorer.subnet.class', { class: result.class })}`]
  ]
  const tooLarge = result && result.hosts > MAX_HOSTS
  const useTitle = !result?.private
    ? t('explorer.subnet.notPrivate')
    : tooLarge
      ? t('explorer.subnet.tooLarge', { max: MAX_HOSTS })
      : t('explorer.subnet.useTargetHint', { cidr: result.cidr })

  return (
    <Card id="explorer.subnet" title={t('explorer.subnet.title')} className="shrink-0">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t('explorer.subnet.address')} className="w-52">
            <Input
              className="font-mono"
              value={state.address}
              placeholder="192.168.1.10/24"
              onChange={(e) => setAddress(e.target.value)}
            />
          </Field>
          <Field label={t('explorer.subnet.mask')} className="w-60">
            <Select
              className="font-mono"
              value={state.prefix}
              onChange={(e) => setState((s) => ({ ...s, prefix: Number(e.target.value) }))}
            >
              {PREFIXES.map((p) => (
                <option key={p} value={p}>
                  /{p} — {netmaskOf(p)}
                </option>
              ))}
            </Select>
          </Field>
          <Button
            disabled={disabled || !result?.private || tooLarge}
            title={useTitle}
            onClick={() => onUseTarget(result.cidr)}
          >
            <FontAwesomeIcon icon={faCrosshairs} className="size-3.5" />
            {t('explorer.subnet.useTarget')}
          </Button>
        </div>

        {result ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] gap-x-8 gap-y-3">
            <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1 text-sm">
              {rows.map(([key, value]) => (
                <Fragment key={key}>
                  <dt className="text-slate-500">{t(`explorer.subnet.fields.${key}`)}</dt>
                  <dd className="font-mono text-slate-200 select-text">{value}</dd>
                </Fragment>
              ))}
            </dl>
            <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1 text-sm">
              {['address', 'netmask', 'network', ...(result.broadcast ? ['broadcast'] : [])].map((key) => (
                <Fragment key={key}>
                  <dt className="text-slate-500">{t(`explorer.subnet.binary.${key}`)}</dt>
                  <dd>
                    <Bits value={result.binary[key]} prefix={result.prefix} />
                  </dd>
                </Fragment>
              ))}
            </dl>
          </div>
        ) : (
          <p className="text-sm text-amber-300">{t('explorer.subnet.invalid')}</p>
        )}
      </div>
    </Card>
  )
}
