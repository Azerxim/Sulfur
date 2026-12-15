import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCopy, faPlay, faPlus, faStop, faTrashCan, faXmark } from '@fortawesome/free-solid-svg-icons'
import {
  Button,
  Card,
  Checkbox,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Select,
  Tabs,
  usePersistentState,
  useStoredState
} from '@azerxim/sulfur-sdk/ui'
import { ACME_DIRECTORIES, ACME_SERVER_PROFILES, DEFAULT_ACME_REQUEST, DEFAULT_ACME_SERVER } from '../shared/constants'
import { caApi } from './api'
import { KeyAlgorithmSelect, useAction } from './Dialogs'
import { t } from '../shared/i18n'

const copy = (text) => navigator.clipboard?.writeText(text).catch(() => {})

/** Création d'un compte ACME : autorité (annuaire), contact, conditions, EAB, confiance. */
function NewAccountDialog({ authorities, serverStatus, onClose, onCreated }) {
  const sulfurUrl = serverStatus?.running ? serverStatus.directoryUrl : null
  const [preset, setPreset] = useState(sulfurUrl ? 'sulfur' : 'letsencryptStaging')
  const [form, setForm] = useState({
    name: '',
    directoryUrl: sulfurUrl ?? ACME_DIRECTORIES.letsencryptStaging,
    email: '',
    agree: false,
    eabKid: '',
    eabHmacKey: '',
    trust: sulfurUrl ? serverStatus.config.authorityId : 'system'
  })
  const { busy, error, setError, run } = useAction()
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const choosePreset = (value) => {
    setPreset(value)
    if (value === 'sulfur') set({ directoryUrl: sulfurUrl, trust: serverStatus.config.authorityId })
    else if (ACME_DIRECTORIES[value]) set({ directoryUrl: ACME_DIRECTORIES[value], trust: 'system' })
  }
  const submit = () => run(async () => onCreated(await caApi.acmeClient.createAccount(form)))

  return (
    <Modal title={t('ca.acme.client.form.title')} onClose={onClose} className="max-w-2xl">
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('ca.acme.client.form.directory')} className="col-span-2">
            <Select value={preset} onChange={(e) => choosePreset(e.target.value)}>
              {Object.keys(ACME_DIRECTORIES).map((key) => (
                <option key={key} value={key}>
                  {t(`ca.acme.client.form.presets.${key}`)}
                </option>
              ))}
              {sulfurUrl && <option value="sulfur">{t('ca.acme.client.form.presets.sulfur')}</option>}
              <option value="custom">{t('ca.acme.client.form.presets.custom')}</option>
            </Select>
          </Field>
          <Field label={t('ca.acme.client.form.directoryUrl')} className="col-span-2">
            <Input
              className="font-mono"
              value={form.directoryUrl}
              placeholder="https://acme.example.org/directory"
              disabled={preset !== 'custom'}
              onChange={(e) => set({ directoryUrl: e.target.value })}
            />
          </Field>
          <Field label={t('ca.acme.client.form.name')}>
            <Input
              value={form.name}
              placeholder={t(`ca.acme.client.form.presets.${preset}`)}
              onChange={(e) => set({ name: e.target.value })}
            />
          </Field>
          <Field label={t('ca.acme.client.form.email')}>
            <Input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
          </Field>
          <Field label={t('ca.acme.client.form.trust')} className="col-span-2">
            <Select value={form.trust} onChange={(e) => set({ trust: e.target.value })}>
              <option value="system">{t('ca.acme.client.form.trustSystem')}</option>
              {authorities.map((a) => (
                <option key={a.id} value={a.id}>
                  {t('ca.acme.client.form.trustAuthority', { name: a.certificate.commonName })}
                </option>
              ))}
              <option value="insecure">{t('ca.acme.client.form.trustInsecure')}</option>
            </Select>
          </Field>
          <Field label={t('ca.acme.client.form.eabKid')}>
            <Input className="font-mono" value={form.eabKid} onChange={(e) => set({ eabKid: e.target.value })} />
          </Field>
          <Field label={t('ca.acme.client.form.eabHmacKey')}>
            <Input
              className="font-mono"
              type="password"
              value={form.eabHmacKey}
              onChange={(e) => set({ eabHmacKey: e.target.value })}
            />
          </Field>
        </div>
        <p className="text-xs text-slate-500">{t('ca.acme.client.form.eab')}</p>
        <Checkbox
          label={t('ca.acme.client.form.agree')}
          checked={form.agree}
          onChange={(e) => set({ agree: e.target.checked })}
        />
        <ErrorBanner error={error} onClose={() => setError(null)} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t('ca.cancel')}
          </Button>
          <Button variant="primary" disabled={busy || !form.directoryUrl.trim()} onClick={submit}>
            {t('ca.acme.client.form.submit')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** Avancement d'une commande : étapes, enregistrements DNS à créer, résultat. */
function OrderProgress({ status, onShow }) {
  const { run, error, setError } = useAction()
  if (!status) return null
  const waitingDns = status.running && status.step === 'dns01'
  return (
    <div className="flex flex-col gap-2 rounded-md border border-ink-800 bg-ink-950 p-3">
      <ol className="flex flex-col gap-0.5 text-xs">
        {status.log.map((entry, i) => (
          <li key={i} className={entry.level === 'error' ? 'text-red-300' : 'text-slate-300'}>
            <span className="mr-2 font-mono text-slate-500">{entry.time.slice(11, 19)}</span>
            {entry.message}
          </li>
        ))}
      </ol>
      {waitingDns && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-amber-300/90">{t('ca.acme.client.dnsRecords')}</p>
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1 pr-3 font-normal">{t('ca.acme.client.recordName')}</th>
                <th className="py-1 pr-3 font-normal">TXT</th>
                <th />
              </tr>
            </thead>
            <tbody className="font-mono">
              {status.dnsRecords.map((r, i) => (
                <tr key={i} className="border-t border-ink-800">
                  <td className="py-1 pr-3 text-slate-200 select-text">{r.name}</td>
                  <td className="py-1 pr-3 break-all text-sulfur-300 select-text">{r.value}</td>
                  <td className="w-8">
                    <Button size="icon" variant="ghost" title={t('ca.acme.copy')} onClick={() => copy(r.value)}>
                      <FontAwesomeIcon icon={faCopy} className="size-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div>
            <Button variant="primary" size="sm" onClick={() => run(() => caApi.acmeClient.continueDns())}>
              {t('ca.acme.client.continueDns')}
            </Button>
          </div>
        </div>
      )}
      {status.result && (
        <div className="flex items-center gap-2 text-xs text-emerald-300">
          {t('ca.acme.client.result', { serial: status.result.serial.slice(0, 16) })}
          <Button size="sm" variant="ghost" onClick={() => onShow(status.result.authorityId)}>
            {t('ca.acme.client.showResult')}
          </Button>
        </div>
      )}
      {status.running && (
        <div>
          <Button size="sm" variant="ghost" onClick={() => run(() => caApi.acmeClient.cancel())}>
            <FontAwesomeIcon icon={faXmark} className="size-3.5" /> {t('ca.acme.client.cancel')}
          </Button>
        </div>
      )}
      <ErrorBanner error={error} onClose={() => setError(null)} />
    </div>
  )
}

/** Client ACME : comptes, demande de certificat, avancement. */
function ClientPanel({ authorities, serverStatus, onChanged, onShow }) {
  const [accounts, setAccounts] = useState(null)
  const [status, setStatus] = useState(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = usePersistentState('ca', 'acmeRequest', DEFAULT_ACME_REQUEST)
  const { busy, error, setError, run } = useAction()
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  useEffect(() => {
    caApi.acmeClient.accounts().then(setAccounts, (err) => setError(err.message))
    caApi.acmeClient.status().then(setStatus, () => {})
    return caApi.acmeClient.onStatus((next) => {
      setStatus(next)
      if (next && !next.running) onChanged()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const account = accounts?.find((a) => a.id === form.accountId) ?? accounts?.[0] ?? null
  const running = !!status?.running
  const remove = () => {
    if (!account || !confirm(t('ca.acme.client.confirmRemove', { name: account.name }))) return
    run(async () => setAccounts(await caApi.acmeClient.removeAccount(account.id)))
  }
  const submit = () => run(async () => setStatus(await caApi.acmeClient.order({ ...form, accountId: account.id })))

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-slate-500">{t('ca.acme.client.hint')}</p>
      <div className="flex items-end gap-2">
        <Field label={t('ca.acme.client.account')} className="flex-1">
          <Select
            value={account?.id ?? ''}
            disabled={!accounts?.length || running}
            onChange={(e) => set({ accountId: e.target.value })}
          >
            {!accounts?.length && <option value="">{t('ca.acme.client.noAccount')}</option>}
            {accounts?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {a.directoryUrl}
              </option>
            ))}
          </Select>
        </Field>
        <Button onClick={() => setCreating(true)} disabled={running}>
          <FontAwesomeIcon icon={faPlus} className="size-3.5" /> {t('ca.acme.client.newAccount')}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title={t('ca.acme.client.removeAccount')}
          disabled={!account || running}
          onClick={remove}
        >
          <FontAwesomeIcon icon={faTrashCan} className="size-3.5" />
        </Button>
      </div>

      <fieldset disabled={!account || running} className="flex flex-col gap-3">
        <div className="grid grid-cols-[2fr_1fr_1fr_1fr] gap-4">
          <Field label={t('ca.acme.client.dns')}>
            <Input
              className="font-mono"
              placeholder="plc.example.org, *.example.org"
              value={form.dns}
              onChange={(e) => set({ dns: e.target.value })}
            />
          </Field>
          <Field label={t('ca.acme.client.ips')}>
            <Input
              className="font-mono"
              placeholder="192.168.1.10"
              value={form.ips}
              onChange={(e) => set({ ips: e.target.value })}
            />
          </Field>
          <Field label={t('ca.fields.keyAlgorithm')}>
            <KeyAlgorithmSelect value={form.keyAlgorithm} onChange={(keyAlgorithm) => set({ keyAlgorithm })} />
          </Field>
          <Field label={t('ca.acme.client.challenge')}>
            <Select value={form.challenge} onChange={(e) => set({ challenge: e.target.value })}>
              {['http-01', 'dns-01'].map((c) => (
                <option key={c} value={c}>
                  {t(`ca.acme.client.challenges.${c}`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {form.challenge === 'http-01' && (
          <div className="flex items-end gap-4">
            <Field label={t('ca.acme.client.http01Port')} className="w-40">
              <Input
                type="number"
                min={1}
                max={65535}
                value={form.http01Port}
                onChange={(e) => set({ http01Port: Number(e.target.value) })}
              />
            </Field>
            <p className="pb-2 text-xs text-slate-500">{t('ca.acme.client.http01Hint', { port: form.http01Port })}</p>
          </div>
        )}
        <div className="flex justify-end">
          <Button
            variant="primary"
            disabled={busy || running || !(form.dns.trim() || form.ips.trim())}
            onClick={submit}
          >
            {t('ca.acme.client.submit')}
          </Button>
        </div>
      </fieldset>
      <ErrorBanner error={error} onClose={() => setError(null)} />
      <OrderProgress status={status} onShow={onShow} />

      {creating && (
        <NewAccountDialog
          authorities={authorities}
          serverStatus={serverStatus}
          onClose={() => setCreating(false)}
          onCreated={({ account: created, accounts: list }) => {
            setAccounts(list)
            set({ accountId: created.id })
            setCreating(false)
          }}
        />
      )}
    </div>
  )
}

/** Serveur ACME : réglages, démarrage, adresse de l'annuaire, exemple Certbot, journal. */
function ServerPanel({ authorities, status, onStatus }) {
  const [config, setConfig] = usePersistentState('ca', 'acmeServer', DEFAULT_ACME_SERVER)
  const [log, setLog] = useState([])
  const { busy, error, setError, run } = useAction()
  const set = (patch) => setConfig((c) => ({ ...c, ...patch }))
  const signers = authorities.filter((a) => a.hasKey && !a.certificate.expired)
  const authorityId = signers.some((a) => a.id === config.authorityId) ? config.authorityId : (signers[0]?.id ?? '')
  const running = !!status?.running

  useEffect(() => {
    caApi.acmeServer.logs().then(setLog, () => {})
    return caApi.acmeServer.onLog((entry) => setLog((l) => [...l.slice(-299), entry]))
  }, [])

  const start = () => run(async () => onStatus(await caApi.acmeServer.start({ ...config, authorityId })))
  const stop = () => run(async () => onStatus(await caApi.acmeServer.stop()))
  const url = status?.directoryUrl
  const certbot =
    url &&
    `REQUESTS_CA_BUNDLE=chaine-autorite.pem certbot certonly --standalone --server ${url} ` +
      `--http-01-port ${status.config.http01Port} --key-type ecdsa --elliptic-curve secp384r1 ` +
      `--agree-tos -m pki@example.org -d plc.example.org`

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-slate-500">{t('ca.acme.server.hint')}</p>
      <fieldset disabled={running} className="grid grid-cols-4 gap-4">
        <Field label={t('ca.acme.server.authority')} className="col-span-2">
          <Select value={authorityId} onChange={(e) => set({ authorityId: e.target.value })}>
            {!signers.length && <option value="">—</option>}
            {signers.map((a) => (
              <option key={a.id} value={a.id}>
                {a.certificate.commonName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('ca.acme.server.host')}>
          <Input className="font-mono" value={config.host} onChange={(e) => set({ host: e.target.value })} />
        </Field>
        <Field label={t('ca.acme.server.port')}>
          <Input
            type="number"
            min={1}
            max={65535}
            value={config.port}
            onChange={(e) => set({ port: Number(e.target.value) })}
          />
        </Field>
        <Field label={t('ca.acme.server.validation')} className="col-span-2">
          <Select value={config.validation} onChange={(e) => set({ validation: e.target.value })}>
            {['challenges', 'auto'].map((v) => (
              <option key={v} value={v}>
                {t(`ca.acme.server.validationModes.${v}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('ca.acme.server.http01Port')}>
          <Input
            type="number"
            min={1}
            max={65535}
            value={config.http01Port}
            disabled={config.validation === 'auto'}
            onChange={(e) => set({ http01Port: Number(e.target.value) })}
          />
        </Field>
        <Field label={t('ca.acme.server.validityDays')}>
          <Input
            type="number"
            min={1}
            max={3650}
            value={config.validityDays}
            onChange={(e) => set({ validityDays: Number(e.target.value) })}
          />
        </Field>
        <Field label={t('ca.acme.server.profile')} className="col-span-2">
          <Select value={config.profile} onChange={(e) => set({ profile: e.target.value })}>
            {ACME_SERVER_PROFILES.map((p) => (
              <option key={p} value={p}>
                {t(`ca.profiles.${p}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Checkbox
          className="col-span-2 self-end pb-2"
          label={t('ca.acme.server.tls')}
          checked={config.tls !== false}
          onChange={(e) => set({ tls: e.target.checked })}
        />
        <Checkbox
          className="col-span-4"
          label={t('ca.acme.server.recommendedKeys')}
          checked={config.recommendedKeys !== false}
          onChange={(e) => set({ recommendedKeys: e.target.checked })}
        />
      </fieldset>

      <div className="flex items-center gap-3">
        {running ? (
          <Button variant="danger" disabled={busy} onClick={stop}>
            <FontAwesomeIcon icon={faStop} className="size-3.5" /> {t('ca.acme.server.stop')}
          </Button>
        ) : (
          <Button variant="primary" disabled={busy || !authorityId} onClick={start}>
            <FontAwesomeIcon icon={faPlay} className="size-3.5" /> {t('ca.acme.server.start')}
          </Button>
        )}
        <span className={`text-xs ${running ? 'text-emerald-300' : 'text-slate-500'}`}>
          {running ? t('ca.acme.server.running', { url }) : t('ca.acme.server.stoppedState')}
          {running && ` · ${t('ca.acme.server.accounts', { count: status.accounts })}`}
        </span>
        {running && (
          <Button size="icon" variant="ghost" title={t('ca.acme.copy')} onClick={() => copy(url)}>
            <FontAwesomeIcon icon={faCopy} className="size-3.5" />
          </Button>
        )}
      </div>
      <ErrorBanner error={error} onClose={() => setError(null)} />

      {running && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-slate-400">{t('ca.acme.server.certbot')}</p>
          <div className="flex items-start gap-2">
            <code className="flex-1 rounded-md border border-ink-800 bg-ink-950 px-3 py-2 font-mono text-xs break-all text-slate-200 select-text">
              {certbot}
            </code>
            <Button size="icon" variant="ghost" title={t('ca.acme.copy')} onClick={() => copy(certbot)}>
              <FontAwesomeIcon icon={faCopy} className="size-3.5" />
            </Button>
          </div>
          {status.config.tls && <p className="text-xs text-slate-500">{t('ca.acme.server.certbotHint')}</p>}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-400">{t('ca.acme.server.log')}</span>
          <Button
            size="sm"
            variant="ghost"
            disabled={!log.length}
            onClick={() => caApi.acmeServer.clearLogs().then(setLog)}
          >
            {t('ca.acme.server.clearLog')}
          </Button>
        </div>
        <div className="max-h-56 overflow-auto rounded-md border border-ink-800 bg-ink-950 p-2 font-mono text-[11px] group-data-resized/card:max-h-none">
          {log.length ? (
            [...log].reverse().map((entry, i) => (
              <div
                key={i}
                className={
                  entry.level === 'error'
                    ? 'text-red-300'
                    : entry.level === 'warn'
                      ? 'text-amber-300'
                      : 'text-slate-300'
                }
              >
                <span className="mr-2 text-slate-500">{entry.time.slice(11, 19)}</span>
                {entry.message}
              </div>
            ))
          ) : (
            <span className="text-slate-600">{t('ca.acme.server.noLog')}</span>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * ACME : client (certificats obtenus d'autorités externes, comme Certbot) et serveur (autorités de
 * Sulfur délivrant des certificats à Certbot ou aux équipements compatibles).
 * `onChanged()` : liste des autorités à relire ; `onShow(id)` : autorité à afficher.
 */
export default function AcmeCard({ authorities, onChanged, onShow }) {
  const [tab, setTab] = useStoredState('sulfur:ca:acmeTab', 'client', ['client', 'server'])
  const [serverStatus, setServerStatus] = useState(null)

  useEffect(() => {
    caApi.acmeServer.status().then(setServerStatus, () => {})
    return caApi.acmeServer.onStatus(setServerStatus)
  }, [])

  return (
    <Card
      id="ca.acme"
      title={t('ca.acme.title')}
      className="shrink-0"
      actions={
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'client', label: t('ca.acme.tabs.client') },
            { id: 'server', label: t('ca.acme.tabs.server') }
          ]}
        />
      }
    >
      {tab === 'client' ? (
        <ClientPanel authorities={authorities} serverStatus={serverStatus} onChanged={onChanged} onShow={onShow} />
      ) : (
        <ServerPanel authorities={authorities} status={serverStatus} onStatus={setServerStatus} />
      )}
    </Card>
  )
}
