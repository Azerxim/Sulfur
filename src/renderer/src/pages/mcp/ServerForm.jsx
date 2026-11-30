import { useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faFloppyDisk } from '@fortawesome/free-solid-svg-icons'
import { Button, Checkbox, ErrorBanner, Field, Input, Select } from '@azerxim/sulfur-sdk/ui'
import { useI18n } from '../../preferences'

export const textareaClass =
  'w-full rounded-md border border-ink-800 bg-ink-950 px-3 py-2 font-mono text-xs text-slate-100 transition-colors placeholder:text-slate-600 hover:border-ink-700 focus:border-sulfur-400 focus:ring-2 focus:ring-sulfur-400/20 focus:outline-none disabled:opacity-50'

export const EMPTY_SERVER = {
  name: '',
  transport: 'stdio',
  command: '',
  args: [],
  cwd: '',
  env: {},
  url: 'http://127.0.0.1:3000/mcp',
  token: '',
  launch: false,
  timeout: 30000,
  autoStart: false
}

/** Variables d'environnement ↔ texte `NOM=valeur`, une par ligne. */
const envToText = (env) =>
  Object.entries(env ?? {})
    .map(([k, v]) => `${k}=${v}`)
    .join('\n')
const textToEnv = (text) =>
  Object.fromEntries(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && line.includes('='))
      .map((line) => [line.slice(0, line.indexOf('=')).trim(), line.slice(line.indexOf('=') + 1)])
  )

/**
 * Formulaire d'un serveur MCP installé : nom, transport (stdio : commande, arguments un par ligne,
 * dossier, variables ; HTTP : adresse, jeton, commande de lancement facultative), délai d'attente,
 * démarrage automatique. `onSave(server)` peut lever une erreur traduite, affichée sous le formulaire.
 */
export default function ServerForm({ initial = EMPTY_SERVER, onSave, onCancel, saveLabel }) {
  const { t } = useI18n()
  const [draft, setDraft] = useState({
    ...EMPTY_SERVER,
    ...initial,
    argsText: (initial.args ?? []).join('\n'),
    envText: envToText(initial.env)
  })
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const runsCommand = draft.transport === 'stdio' || draft.launch

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { argsText, envText, ...server } = draft
      await onSave({
        ...server,
        args: argsText.split(/\r?\n/).filter((a) => a !== ''),
        env: textToEnv(envText)
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <div className="grid grid-cols-[2fr_1fr_1fr] gap-3">
        <Field label={t('mcpServers.form.name')}>
          <Input value={draft.name} placeholder="TiaMcp" onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label={t('mcpServers.form.transport')}>
          <Select value={draft.transport} onChange={(e) => set({ transport: e.target.value })}>
            <option value="stdio">{t('mcpServers.transports.stdio')}</option>
            <option value="http">{t('mcpServers.transports.http')}</option>
          </Select>
        </Field>
        <Field label={t('mcpServers.form.timeout')}>
          <Input
            type="number"
            min={1000}
            step={1000}
            value={draft.timeout}
            onChange={(e) => set({ timeout: Number(e.target.value) })}
          />
        </Field>
      </div>

      {draft.transport === 'http' && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-[2fr_1fr] gap-3">
            <Field label={t('mcpServers.form.url')}>
              <Input className="font-mono" value={draft.url} onChange={(e) => set({ url: e.target.value })} />
            </Field>
            <Field label={t('mcpServers.form.token')}>
              <Input
                className="font-mono"
                value={draft.token}
                placeholder={t('mcpServers.form.noToken')}
                onChange={(e) => set({ token: e.target.value })}
              />
            </Field>
          </div>
          <Checkbox
            label={t('mcpServers.form.launch')}
            checked={draft.launch}
            onChange={(e) => set({ launch: e.target.checked })}
          />
        </div>
      )}

      {runsCommand && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('mcpServers.form.command')}>
              <Input
                className="font-mono"
                value={draft.command}
                placeholder="C:\Program Files\TiaMcp\TiaMcp.exe"
                onChange={(e) => set({ command: e.target.value })}
              />
            </Field>
            <Field label={t('mcpServers.form.cwd')}>
              <Input
                className="font-mono"
                value={draft.cwd}
                placeholder={t('mcpServers.form.cwdDefault')}
                onChange={(e) => set({ cwd: e.target.value })}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('mcpServers.form.args')}>
              <textarea
                rows={4}
                className={textareaClass}
                value={draft.argsText}
                placeholder={'--allow-online\n--port\n3000'}
                onChange={(e) => set({ argsText: e.target.value })}
              />
            </Field>
            <Field label={t('mcpServers.form.env')}>
              <textarea
                rows={4}
                className={textareaClass}
                value={draft.envText}
                placeholder="NOM=valeur"
                onChange={(e) => set({ envText: e.target.value })}
              />
            </Field>
          </div>
          <p className="text-xs text-slate-500">{t('mcpServers.form.commandHint')}</p>
        </>
      )}

      <Checkbox
        label={t('mcpServers.form.autoStart')}
        checked={draft.autoStart}
        onChange={(e) => set({ autoStart: e.target.checked })}
      />
      <ErrorBanner error={error} onClose={() => setError(null)} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          <FontAwesomeIcon icon={faFloppyDisk} className="size-4" /> {saveLabel ?? t('mcpServers.form.save')}
        </Button>
        {onCancel && (
          <Button type="button" onClick={onCancel}>
            {t('mcpServers.form.cancel')}
          </Button>
        )}
      </div>
    </form>
  )
}
