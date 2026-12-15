import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowsRotate, faCheck, faCopy, faNetworkWired, faPen } from '@fortawesome/free-solid-svg-icons'
import { Button, Card, ErrorBanner } from '@azerxim/sulfur-sdk/ui'
import { prefixToMask } from '@shared/network'
import { useI18n } from '../preferences'
import AdapterEditor from './info/AdapterEditor'

function CopyButton({ text }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  return (
    <Button
      variant="ghost"
      size="icon"
      title={t('ui.copy')}
      onClick={() => {
        navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1200)
      }}
    >
      {copied ? (
        <FontAwesomeIcon icon={faCheck} className="size-3.5 text-emerald-400" />
      ) : (
        <FontAwesomeIcon icon={faCopy} className="size-3.5" />
      )}
    </Button>
  )
}

/** Résumé de la configuration IPv4 d'une carte : DHCP ou adresse fixe, passerelle, DNS. */
function AdapterSummary({ adapter }) {
  const { t } = useI18n()
  const parts = []
  if (adapter.dhcp !== null && adapter.dhcp !== undefined)
    parts.push(adapter.dhcp ? t('info.adapters.dhcp') : t('info.adapters.static'))
  if (adapter.gateways.length) parts.push(`${t('info.adapters.gateway')} ${adapter.gateways.join(', ')}`)
  if (adapter.dnsServers.length) parts.push(`${t('info.adapters.dns')} ${adapter.dnsServers.join(', ')}`)
  if (!parts.length) return null
  return (
    <div className="border-b border-ink-800 px-3 py-1.5 text-xs text-slate-400 select-text">{parts.join(' · ')}</div>
  )
}

export default function InfoPage() {
  const { t } = useI18n()
  const [info, setInfo] = useState(null)
  const [adapters, setAdapters] = useState(null)
  const [editing, setEditing] = useState(null)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const [showInternal, setShowInternal] = useState(false)

  const load = () => {
    window.sulfur
      .invoke('system:info')
      .then((data) => {
        setInfo(data)
        setError(null)
      })
      .catch((err) => setError(err.message))
    // Configuration des cartes (Windows, par PowerShell : plus lente, chargée à part).
    window.sulfur
      .invoke('system:adapters')
      .then(setAdapters)
      .catch((err) => setError(err.message))
  }

  useEffect(() => {
    load()
  }, [])

  const applied = (name, list) => {
    setAdapters(list)
    setEditing(null)
    setNotice(t('info.adapters.applied', { name }))
    load()
  }

  const byName = new Map((adapters?.adapters ?? []).map((a) => [a.name, a]))
  const osNames = new Set((info?.interfaces ?? []).map((i) => i.name))
  // Interfaces actives (vues par Node), puis cartes sans adresse active (désactivées, débranchées).
  const interfaces = [
    ...(info?.interfaces ?? []).filter((i) => showInternal || !i.internal),
    ...(adapters?.adapters ?? [])
      .filter((a) => !osNames.has(a.name))
      .map((a) => ({
        name: a.name,
        internal: false,
        mac: a.mac ? a.mac.replaceAll('-', ':').toLowerCase() : null,
        addresses: a.addresses.map((x) => ({ family: 'IPv4', address: x.address, netmask: prefixToMask(x.prefix) }))
      }))
  ]
  const canEdit = !!adapters?.supported && !!adapters?.elevated
  const mainIps = (info?.interfaces ?? []).flatMap((i) => i.addresses).filter((a) => !a.internal && a.family === 'IPv4')

  return (
    <div className="flex flex-col gap-3 p-4">
      <ErrorBanner error={error} onClose={() => setError(null)} />

      {info && (
        <Card id="info.system" title={t('info.system')}>
          <dl className="grid grid-cols-[200px_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-slate-500">{t('info.hostname')}</dt>
            <dd className="font-mono text-slate-200 select-text">{info.hostname}</dd>
            <dt className="text-slate-500">{t('info.os')}</dt>
            <dd className="text-slate-200">
              {info.platform} ({info.arch})
            </dd>
            <dt className="text-slate-500">{t('info.appVersion')}</dt>
            <dd className="text-slate-200">{info.appVersion}</dd>
            <dt className="text-slate-500">{t('info.runtime')}</dt>
            <dd className="text-slate-200">
              {info.versions.electron} / {info.versions.node}
            </dd>
          </dl>
        </Card>
      )}

      <Card
        id="info.ips"
        title={t('info.ips')}
        actions={
          <Button variant="ghost" size="sm" onClick={load}>
            <FontAwesomeIcon icon={faArrowsRotate} className="size-3.5" /> {t('ui.refresh')}
          </Button>
        }
      >
        {mainIps.length ? (
          <div className="flex flex-wrap gap-3">
            {mainIps.map((a) => (
              <div key={a.address} className="flex items-center gap-2 rounded-md bg-ink-950 py-1.5 pr-1.5 pl-3">
                <span className="font-mono text-lg text-sulfur-300 select-text">{a.address}</span>
                <CopyButton text={a.address} />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">{info ? t('info.noIp') : t('ui.loading')}</p>
        )}
      </Card>

      <Card
        id="info.interfaces"
        title={t('info.interfaces')}
        actions={
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <input
              type="checkbox"
              className="size-3.5 accent-sulfur-400"
              checked={showInternal}
              onChange={(e) => setShowInternal(e.target.checked)}
            />
            {t('info.showInternal')}
          </label>
        }
      >
        <div className="flex flex-col gap-3">
          {adapters?.supported && !adapters.elevated && (
            <p className="text-xs text-slate-500">{t('info.adapters.needsAdmin')}</p>
          )}
          {notice && <p className="text-xs text-emerald-300">{notice}</p>}
          {interfaces.map((itf) => {
            const adapter = byName.get(itf.name)
            return (
              <div key={itf.name} className="rounded-md border border-ink-800">
                <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 px-3 py-2 text-sm">
                  <FontAwesomeIcon icon={faNetworkWired} className="size-4 text-slate-500" />
                  <span className="font-medium text-slate-200">{itf.name}</span>
                  {adapter && (
                    <span className="truncate text-xs text-slate-500" title={adapter.description}>
                      {adapter.description}
                    </span>
                  )}
                  {itf.internal && (
                    <span className="rounded bg-ink-800 px-1.5 text-[11px] text-slate-400">{t('info.internal')}</span>
                  )}
                  {adapter && adapter.status !== 'Up' && (
                    <span className="rounded bg-ink-800 px-1.5 text-[11px] text-amber-300">
                      {t(`info.adapters.states.${adapter.status}`, null, adapter.status)}
                    </span>
                  )}
                  <span className="ml-auto flex items-center gap-2">
                    {itf.mac && <span className="font-mono text-xs text-slate-500 select-text">MAC {itf.mac}</span>}
                    {adapter && (
                      <Button
                        size="sm"
                        variant={editing === adapter.name ? 'secondary' : 'ghost'}
                        disabled={!canEdit}
                        title={canEdit ? undefined : t('info.adapters.needsAdmin')}
                        onClick={() => {
                          setNotice(null)
                          setEditing(editing === adapter.name ? null : adapter.name)
                        }}
                      >
                        <FontAwesomeIcon icon={faPen} className="size-3" /> {t('info.adapters.edit')}
                      </Button>
                    )}
                  </span>
                </div>
                {adapter && <AdapterSummary adapter={adapter} />}
                <table className="w-full text-sm">
                  <tbody className="font-mono text-[13px]">
                    {itf.addresses.map((a) => (
                      <tr key={a.address} className="border-t border-ink-800 first:border-t-0">
                        <td className="w-16 px-3 py-1.5 font-sans text-xs text-slate-500">{a.family}</td>
                        <td className="px-3 py-1.5 break-all text-slate-200 select-text">{a.address}</td>
                        <td className="px-3 py-1.5 text-slate-500 select-text">{a.netmask}</td>
                        <td className="w-10 px-1.5 py-1 text-right">
                          <CopyButton text={a.address} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {adapter && editing === adapter.name && (
                  <AdapterEditor
                    key={adapter.index}
                    adapter={adapter}
                    onCancel={() => setEditing(null)}
                    onApplied={(list) => applied(adapter.name, list)}
                  />
                )}
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}
