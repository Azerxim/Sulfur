import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCopy, faDownload, faFileArrowUp } from '@fortawesome/free-solid-svg-icons'
import { Button, Checkbox, ErrorBanner, Field, Input, Modal, Select, Tabs } from '@azerxim/sulfur-sdk/ui'
import { formatDate } from '@azerxim/sulfur-sdk'
import {
  DEFAULT_AUTHORITY,
  EXPORT_FORMATS,
  KEY_ALGORITHM_STATUS,
  KEY_ALGORITHMS,
  KEY_STATUSES,
  REVOCATION_REASONS
} from '../shared/constants'
import { caApi } from './api'
import { t } from '../shared/i18n'

/** Exécute une action asynchrone avec indicateur d'attente et message d'erreur. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const run = async (action) => {
    setBusy(true)
    setError(null)
    try {
      return await action()
    } catch (err) {
      setError(err.message)
      return undefined
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}

const textareaClass =
  'min-h-28 w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-sulfur-500 focus:outline-none'

export function TextArea({ className = '', ...props }) {
  return <textarea spellCheck={false} className={`${textareaClass} ${className}`} {...props} />
}

/**
 * Choix de l'algorithme de clé, groupé : post-quantique (CNSA 2.0), classique admis en transition
 * (CNSA 1.0), compatibilité à remplacer.
 */
export function KeyAlgorithmSelect({ value, onChange }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      {KEY_STATUSES.map((status) => (
        <optgroup key={status} label={t(`ca.keyGroups.${status}`)}>
          {KEY_ALGORITHMS.filter((k) => KEY_ALGORITHM_STATUS[k] === status).map((k) => (
            <option key={k} value={k}>
              {t(`ca.keyAlgorithms.${k}`)}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  )
}

/**
 * Statut d'une clé existante (description « ECDSA P-384 », « RSA 2048 », « ML-DSA-87 »…) :
 * 'cnsa2', 'cnsa1' ou 'legacy' (à remplacer).
 */
export function keyStatusOf(description) {
  const text = String(description ?? '')
  if (text === 'ML-DSA-87') return 'cnsa2'
  if (/^ML-DSA/.test(text)) return 'cnsa1'
  if (/^ECDSA P-(384|521)$/.test(text)) return 'cnsa1'
  const rsa = text.match(/^RSA (\d+)$/)
  if (rsa) return Number(rsa[1]) >= 3072 ? 'cnsa1' : 'legacy'
  return 'legacy'
}

/** Création d'une autorité racine, ou intermédiaire signée par `parent`. */
/** Champs du nom de l'autorité, hors CN (repris de l'autorité parente pour une intermédiaire). */
const INHERITED_FIELDS = ['organization', 'organizationalUnit', 'country', 'state', 'locality', 'email']

/** Champs du nom repris de l'autorité `parent` (sujet de son certificat). */
const inheritedFrom = (parent) =>
  parent ? Object.fromEntries(INHERITED_FIELDS.map((key) => [key, parent.certificate.subjectFields?.[key] ?? ''])) : {}

export function CreateAuthorityDialog({ authorities, parentId, onClose, onCreated }) {
  const [form, setForm] = useState(() => ({
    ...DEFAULT_AUTHORITY,
    ...inheritedFrom(authorities.find((a) => a.id === parentId)),
    parentId: parentId ?? ''
  }))
  const { busy, error, setError, run } = useAction()
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  // Parents possibles : autorités valides qui ont leur clé et peuvent avoir des intermédiaires.
  const parents = authorities.filter((a) => a.hasKey && a.certificate.pathLength !== 0 && !a.certificate.expired)
  const intermediate = !!form.parentId

  useEffect(() => {
    if (intermediate && form.commonName === DEFAULT_AUTHORITY.commonName) set({ commonName: 'Sulfur Test Issuing CA' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intermediate])

  const submit = () =>
    run(async () => {
      const result = await caApi.createAuthority(form)
      onCreated(result)
    })

  return (
    <Modal title={t('ca.create.title')} onClose={onClose} className="max-w-2xl">
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('ca.create.parent')} className="col-span-2">
            <Select
              value={form.parentId}
              onChange={(e) =>
                set({
                  parentId: e.target.value,
                  ...inheritedFrom(authorities.find((a) => a.id === e.target.value))
                })
              }
            >
              <option value="">{t('ca.create.noParent')}</option>
              {parents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.certificate.commonName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('ca.fields.commonName')} className="col-span-2">
            <Input value={form.commonName} onChange={(e) => set({ commonName: e.target.value })} autoFocus />
          </Field>
          <Field label={t('ca.fields.organization')}>
            <Input value={form.organization} onChange={(e) => set({ organization: e.target.value })} />
          </Field>
          <Field label={t('ca.fields.organizationalUnit')}>
            <Input value={form.organizationalUnit} onChange={(e) => set({ organizationalUnit: e.target.value })} />
          </Field>
          <Field label={t('ca.fields.country')}>
            <Input
              maxLength={2}
              placeholder="FR"
              value={form.country}
              onChange={(e) => set({ country: e.target.value })}
            />
          </Field>
          <Field label={t('ca.fields.state')}>
            <Input maxLength={128} value={form.state} onChange={(e) => set({ state: e.target.value })} />
          </Field>
          <Field label={t('ca.fields.locality')}>
            <Input maxLength={128} value={form.locality} onChange={(e) => set({ locality: e.target.value })} />
          </Field>
          <Field label={t('ca.fields.email')}>
            <Input
              type="email"
              maxLength={255}
              placeholder="pki@example.org"
              value={form.email}
              onChange={(e) => set({ email: e.target.value })}
            />
          </Field>
          <Field label={t('ca.fields.validityDays')}>
            <Input
              type="number"
              min={1}
              value={form.validityDays}
              onChange={(e) => set({ validityDays: Number(e.target.value) })}
            />
          </Field>
          <Field label={t('ca.fields.keyAlgorithm')}>
            <KeyAlgorithmSelect value={form.keyAlgorithm} onChange={(keyAlgorithm) => set({ keyAlgorithm })} />
          </Field>
        </div>
        <p className="text-xs text-slate-500">
          {intermediate ? t('ca.create.intermediateHint') : t('ca.create.rootHint')}
        </p>
        <ErrorBanner error={error} onClose={() => setError(null)} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t('ca.cancel')}
          </Button>
          <Button variant="primary" disabled={busy || !form.commonName.trim()} onClick={submit}>
            {busy ? t('ca.create.creating') : t('ca.create.submit')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** Champ texte PEM avec lecture d'un fichier (PEM ou DER). */
export function PemField({ label, kind, value, onChange, placeholder }) {
  const [error, setError] = useState(null)
  const pick = () =>
    caApi
      .pickFile(kind)
      .then((file) => file && onChange(file.content))
      .catch((err) => setError(err.message))
  return (
    <Field label={label}>
      <TextArea value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={pick}>
          <FontAwesomeIcon icon={faFileArrowUp} className="size-3.5" /> {t('ca.import.pickFile')}
        </Button>
        {error && <span className="text-xs text-red-300">{error}</span>}
      </div>
    </Field>
  )
}

/**
 * Import d'une autorité existante, ou d'un certificat déjà signé (rangé sous son autorité émettrice) :
 * certificat et clé privée (facultative, éventuellement chiffrée), ou fichier PKCS#12 (.p12 / .pfx).
 * `onImported({ id, list })` : `id` est l'autorité ajoutée, ou l'émettrice du certificat importé.
 */
export function ImportAuthorityDialog({ onClose, onImported }) {
  const [mode, setMode] = useState('pem')
  const [form, setForm] = useState({ certificate: '', privateKey: '', passphrase: '' })
  const [p12, setP12] = useState({ name: '', data: '', password: '', chain: true })
  const [pickError, setPickError] = useState(null)
  const { busy, error, setError, run } = useAction()
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const pickP12 = () => {
    setPickError(null)
    caApi
      .pickFile('p12')
      .then((file) => file && setP12((f) => ({ ...f, name: file.name, data: file.content })))
      .catch((err) => setPickError(err.message))
  }
  const submit = () =>
    run(async () => {
      if (mode === 'p12') {
        onImported(await caApi.importPkcs12({ data: p12.data, password: p12.password, chain: p12.chain }))
      } else {
        onImported(await caApi.importAuthority(form))
      }
    })
  const ready = mode === 'p12' ? !!p12.data : !!form.certificate.trim()
  return (
    <Modal title={t('ca.import.title')} onClose={onClose} className="max-w-2xl">
      <div className="flex flex-col gap-4">
        <Tabs
          value={mode}
          onChange={(value) => {
            setMode(value)
            setError(null)
          }}
          tabs={[
            { id: 'pem', label: t('ca.import.modes.pem') },
            { id: 'p12', label: t('ca.import.modes.p12') }
          ]}
        />
        {mode === 'pem' ? (
          <>
            <p className="text-xs text-slate-500">{t('ca.import.hint')}</p>
            <PemField
              label={t('ca.import.certificate')}
              kind="certificate"
              placeholder="-----BEGIN CERTIFICATE-----"
              value={form.certificate}
              onChange={(certificate) => set({ certificate })}
            />
            <PemField
              label={t('ca.import.privateKey')}
              kind="key"
              placeholder="-----BEGIN PRIVATE KEY-----"
              value={form.privateKey}
              onChange={(privateKey) => set({ privateKey })}
            />
            {form.privateKey.trim() ? (
              <Field label={t('ca.import.passphrase')}>
                <Input type="password" value={form.passphrase} onChange={(e) => set({ passphrase: e.target.value })} />
              </Field>
            ) : (
              <p className="text-xs text-amber-300/80">{t('ca.import.noKeyHint')}</p>
            )}
          </>
        ) : (
          <>
            <p className="text-xs text-slate-500">{t('ca.import.p12Hint')}</p>
            <Field label={t('ca.import.p12File')}>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={pickP12}>
                  <FontAwesomeIcon icon={faFileArrowUp} className="size-3.5" /> {t('ca.import.pickFile')}
                </Button>
                <span className={`truncate font-mono text-xs ${p12.name ? 'text-slate-200' : 'text-slate-500'}`}>
                  {p12.name || t('ca.import.p12None')}
                </span>
              </div>
              {pickError && <span className="text-xs text-red-300">{pickError}</span>}
            </Field>
            <Field label={t('ca.import.p12Password')}>
              <Input
                type="password"
                value={p12.password}
                onChange={(e) => setP12((f) => ({ ...f, password: e.target.value }))}
                onKeyDown={(e) => e.key === 'Enter' && ready && !busy && submit()}
              />
            </Field>
            <Checkbox
              label={t('ca.import.p12Chain')}
              checked={p12.chain}
              onChange={(e) => setP12((f) => ({ ...f, chain: e.target.checked }))}
            />
          </>
        )}
        <ErrorBanner error={error} onClose={() => setError(null)} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t('ca.cancel')}
          </Button>
          <Button variant="primary" disabled={busy || !ready} onClick={submit}>
            {t('ca.import.submit')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/**
 * Export d'un certificat (`serial`) ou de l'autorité (`serial` absent) dans le format choisi.
 * `hasKey` : la clé privée est connue (absente pour une CSR signée).
 */
export function ExportDialog({ authorityId, serial, hasKey, name, onClose }) {
  const formats = EXPORT_FORMATS.filter((f) => hasKey || (f !== 'key-pem' && f !== 'p12'))
  const [format, setFormat] = useState(formats[0])
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saved, setSaved] = useState(null)
  const { busy, error, setError, run } = useAction()
  const mismatch = format === 'p12' && password !== confirm

  const submit = () =>
    run(async () => {
      const result = await caApi.exportFile(authorityId, serial ?? null, format, { password })
      if (result) setSaved(result.filePath)
    })

  return (
    <Modal title={t('ca.export.titleOf', { name })} onClose={onClose} className="max-w-xl">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          {formats.map((f) => (
            <label key={f} className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 hover:bg-ink-800">
              <input
                type="radio"
                name="format"
                className="mt-1 accent-sulfur-400"
                checked={format === f}
                onChange={() => setFormat(f)}
              />
              <span>
                <span className="block text-sm text-slate-200">{t(`ca.formats.${f}`)}</span>
                <span className="block text-xs text-slate-500">{t(`ca.formatHints.${f}`)}</span>
              </span>
            </label>
          ))}
        </div>
        {format === 'p12' && (
          <div className="grid grid-cols-2 gap-4">
            <Field label={t('ca.export.password')}>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field label={t('ca.export.passwordConfirm')}>
              <Input
                type="password"
                value={confirm}
                className={mismatch && confirm ? 'border-red-500/60' : ''}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </Field>
            <p className="col-span-2 text-xs text-slate-500">{t('ca.export.passwordHint')}</p>
          </div>
        )}
        {(format === 'key-pem' || format === 'p12') && (
          <p className="text-xs text-amber-300/80">{t('ca.export.keyWarning')}</p>
        )}
        {saved && <p className="text-xs break-all text-emerald-300">{t('ca.export.saved', { path: saved })}</p>}
        <ErrorBanner error={error} onClose={() => setError(null)} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t('ui.close')}
          </Button>
          <Button variant="primary" disabled={busy || mismatch} onClick={submit}>
            <FontAwesomeIcon icon={faDownload} className="size-3.5" /> {t('ca.export.submit')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** Révocation d'un certificat émis, avec son motif. */
export function RevokeDialog({ authorityId, entry, onClose, onRevoked }) {
  const [reason, setReason] = useState('unspecified')
  const { busy, error, setError, run } = useAction()
  const submit = () =>
    run(async () => {
      onRevoked(await caApi.revoke(authorityId, entry.serial, reason))
    })
  return (
    <Modal title={t('ca.revoke.title', { name: entry.certificate.commonName })} onClose={onClose} className="max-w-lg">
      <div className="flex flex-col gap-4">
        <Field label={t('ca.revoke.reason')}>
          <Select value={reason} onChange={(e) => setReason(e.target.value)}>
            {Object.keys(REVOCATION_REASONS).map((r) => (
              <option key={r} value={r}>
                {t(`ca.reasons.${r}`)}
              </option>
            ))}
          </Select>
        </Field>
        <p className="text-xs text-slate-500">{t('ca.revoke.hint')}</p>
        <ErrorBanner error={error} onClose={() => setError(null)} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t('ca.cancel')}
          </Button>
          <Button variant="danger" disabled={busy} onClick={submit}>
            {t('ca.revoke.submit')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function Row({ label, children }) {
  if (children === null || children === undefined || children === '' || children?.length === 0) return null
  return (
    <>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="font-mono text-xs break-all text-slate-200 select-text">
        {Array.isArray(children) ? children.join(', ') : children}
      </dd>
    </>
  )
}

/** Détail d'un certificat : champs décodés et texte PEM (copiable). */
export function DetailsDialog({ authorityId, serial, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    caApi
      .details(authorityId, serial ?? null)
      .then(setData)
      .catch((err) => setError(err.message))
  }, [authorityId, serial])
  const c = data?.certificate
  const copy = () => {
    navigator.clipboard.writeText(data.pem)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <Modal
      title={c ? c.commonName : t('ui.loading')}
      onClose={onClose}
      className="max-w-3xl"
      actions={
        data && (
          <Button size="sm" variant="ghost" onClick={copy}>
            <FontAwesomeIcon icon={faCopy} className="size-3.5" />{' '}
            {copied ? t('ca.details.copied') : t('ca.details.copyPem')}
          </Button>
        )
      }
    >
      <ErrorBanner error={error} />
      {c && (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-[10rem_minmax(0,1fr)] gap-x-4 gap-y-1.5">
            <Row label={t('ca.details.subject')}>{c.subject}</Row>
            <Row label={t('ca.details.issuer')}>{c.issuer}</Row>
            <Row label={t('ca.details.serial')}>{c.serial}</Row>
            <Row label={t('ca.details.validity')}>
              {t('ca.details.validityRange', { from: formatDate(c.notBefore), to: formatDate(c.notAfter) })}
            </Row>
            <Row label={t('ca.details.key')}>{c.key}</Row>
            <Row label={t('ca.details.type')}>
              {c.isCa
                ? c.pathLength === 0
                  ? t('ca.details.intermediateCa')
                  : t('ca.details.rootCa')
                : t('ca.details.endEntity')}
            </Row>
            <Row label="DNS">{c.dns}</Row>
            <Row label="IP">{c.ips}</Row>
            <Row label="URI">{c.uris}</Row>
            <Row label={t('ca.details.keyUsages')}>{c.keyUsages}</Row>
            <Row label={t('ca.details.extendedKeyUsages')}>{c.extendedKeyUsages}</Row>
            <Row label={t('ca.details.role')}>{c.role}</Row>
            <Row label="SHA-256">{c.thumbprint}</Row>
            <Row label="SHA-1">{c.sha1}</Row>
          </dl>
          <TextArea readOnly value={data.pem} className="min-h-48" />
        </div>
      )}
    </Modal>
  )
}
