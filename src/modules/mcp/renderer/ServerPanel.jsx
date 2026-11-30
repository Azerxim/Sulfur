import { useMemo, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBook, faComment, faPlus, faTrashCan, faWrench } from '@fortawesome/free-solid-svg-icons'
import { Button, Card, CommitInput, Field, Select, Tabs, usePersistentState } from '@azerxim/sulfur-sdk/ui'
import { instanceSection } from '@azerxim/sulfur-sdk'
import { DEFAULT_SERVER_CONFIG, TOOL_RESPONSE_TYPES } from '../shared/constants'
import { mcpApi } from './api'
import { ActivityCards, CommitTextarea, EndpointCard } from './parts'
import { t } from '../shared/i18n'

const NEW_ITEMS = {
  tools: (n) => ({
    name: `tool_${n}`,
    title: '',
    description: '',
    inputSchema: '{\n  "type": "object",\n  "properties": {}\n}',
    responseType: 'text',
    response: 'OK'
  }),
  resources: (n) => ({ uri: `sulfur://resource/${n}`, name: `resource-${n}`, mimeType: 'text/plain', text: '' }),
  prompts: (n) => ({ name: `prompt_${n}`, description: '', arguments: '', text: '' })
}

/** Bloc d'un élément du catalogue, avec son bouton de suppression. */
function Item({ onRemove, children }) {
  return (
    <div className="flex gap-3 rounded-md border border-ink-800 p-3">
      <div className="flex min-w-0 flex-1 flex-col gap-3">{children}</div>
      <Button variant="ghost" size="icon" title={t('ui.remove')} onClick={onRemove}>
        <FontAwesomeIcon icon={faTrashCan} className="size-3.5" />
      </Button>
    </div>
  )
}

function ToolItem({ tool, set, calls }) {
  return (
    <>
      <div className="grid grid-cols-[1fr_1fr_2fr] gap-3">
        <Field label={t('mcp.catalog.toolName')}>
          <CommitInput className="font-mono" value={tool.name} onCommit={(name) => set({ name })} />
        </Field>
        <Field label={t('mcp.catalog.title')}>
          <CommitInput value={tool.title ?? ''} onCommit={(title) => set({ title })} />
        </Field>
        <Field label={t('mcp.catalog.description')}>
          <CommitInput value={tool.description ?? ''} onCommit={(description) => set({ description })} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('mcp.catalog.inputSchema')}>
          <CommitTextarea rows={6} value={tool.inputSchema} onCommit={(inputSchema) => set({ inputSchema })} />
        </Field>
        <div className="flex flex-col gap-3">
          <Field label={t('mcp.catalog.responseType')}>
            <Select value={tool.responseType} onChange={(e) => set({ responseType: e.target.value })}>
              {TOOL_RESPONSE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`mcp.catalog.responseTypes.${type}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('mcp.catalog.response')}>
            <CommitTextarea rows={3} value={tool.response} onCommit={(response) => set({ response })} />
          </Field>
        </div>
      </div>
      {calls > 0 && <p className="text-xs text-slate-500">{t('mcp.catalog.calls', { count: calls })}</p>}
    </>
  )
}

function ResourceItem({ resource, set }) {
  return (
    <>
      <div className="grid grid-cols-[2fr_1fr_1fr] gap-3">
        <Field label={t('mcp.catalog.uri')}>
          <CommitInput className="font-mono" value={resource.uri} onCommit={(uri) => set({ uri })} />
        </Field>
        <Field label={t('ui.name')}>
          <CommitInput value={resource.name ?? ''} onCommit={(name) => set({ name })} />
        </Field>
        <Field label={t('mcp.catalog.mimeType')}>
          <CommitInput
            className="font-mono"
            value={resource.mimeType ?? ''}
            onCommit={(mimeType) => set({ mimeType })}
          />
        </Field>
      </div>
      <Field label={t('mcp.catalog.content')}>
        <CommitTextarea rows={3} value={resource.text ?? ''} onCommit={(text) => set({ text })} />
      </Field>
    </>
  )
}

function PromptItem({ prompt, set }) {
  return (
    <>
      <div className="grid grid-cols-[1fr_2fr_1.5fr] gap-3">
        <Field label={t('ui.name')}>
          <CommitInput className="font-mono" value={prompt.name} onCommit={(name) => set({ name })} />
        </Field>
        <Field label={t('mcp.catalog.description')}>
          <CommitInput value={prompt.description ?? ''} onCommit={(description) => set({ description })} />
        </Field>
        <Field label={t('mcp.catalog.arguments')}>
          <CommitInput
            className="font-mono"
            value={prompt.arguments ?? ''}
            placeholder="text, language"
            onCommit={(args) => set({ arguments: args })}
          />
        </Field>
      </div>
      <Field label={t('mcp.catalog.promptText')}>
        <CommitTextarea rows={3} value={prompt.text ?? ''} onCommit={(text) => set({ text })} />
      </Field>
    </>
  )
}

function CatalogCard({ config, apply, calls }) {
  const [tab, setTab] = useState('tools')
  const list = config[tab] ?? []
  const setItem = (index, patch) =>
    apply({ [tab]: list.map((item, i) => (i === index ? { ...item, ...patch } : item)) })
  const remove = (index) => apply({ [tab]: list.filter((_, i) => i !== index) })
  const add = () => apply({ [tab]: [...list, NEW_ITEMS[tab](list.length + 1)] })
  const tabs = [
    { id: 'tools', label: t('mcp.catalog.tools', { count: config.tools.length }), icon: faWrench },
    { id: 'resources', label: t('mcp.catalog.resources', { count: config.resources.length }), icon: faBook },
    { id: 'prompts', label: t('mcp.catalog.prompts', { count: config.prompts.length }), icon: faComment }
  ]
  return (
    <Card id="mcp.server.catalog" title={t('mcp.catalog.heading')} className="shrink-0">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <Tabs tabs={tabs} value={tab} onChange={setTab} />
          <Button size="sm" onClick={add}>
            <FontAwesomeIcon icon={faPlus} className="size-3.5" /> {t('ui.add')}
          </Button>
        </div>
        {list.length === 0 && <p className="text-sm text-slate-500">{t('mcp.catalog.empty')}</p>}
        {list.map((item, i) => (
          <Item key={i} onRemove={() => remove(i)}>
            {tab === 'tools' && <ToolItem tool={item} set={(p) => setItem(i, p)} calls={calls?.[item.name] ?? 0} />}
            {tab === 'resources' && <ResourceItem resource={item} set={(p) => setItem(i, p)} />}
            {tab === 'prompts' && <PromptItem prompt={item} set={(p) => setItem(i, p)} />}
          </Item>
        ))}
        <p className="text-xs text-slate-500">{t('mcp.catalog.hint')}</p>
      </div>
    </Card>
  )
}

function InfoCard({ config, apply }) {
  return (
    <Card id="mcp.server.info" title={t('mcp.info.title')} className="shrink-0">
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('mcp.info.name')}>
            <CommitInput
              className="font-mono"
              value={config.serverName}
              onCommit={(serverName) => apply({ serverName })}
            />
          </Field>
          <Field label={t('mcp.info.version')}>
            <CommitInput
              className="font-mono"
              value={config.serverVersion}
              onCommit={(serverVersion) => apply({ serverVersion })}
            />
          </Field>
        </div>
        <Field label={t('mcp.info.instructions')}>
          <CommitTextarea
            rows={2}
            value={config.instructions}
            placeholder={t('mcp.info.instructionsHint')}
            onCommit={(instructions) => apply({ instructions })}
          />
        </Field>
      </div>
    </Card>
  )
}

export default function ServerPanel({ instance, status }) {
  const api = useMemo(() => mcpApi.server(instance.id), [instance.id])
  const [config, setConfig] = usePersistentState('mcp', instanceSection('server', instance.id), DEFAULT_SERVER_CONFIG)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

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
  const live = (action) => action().catch((err) => setError(err.message))
  const update = (patch) => setConfig((c) => ({ ...c, ...patch }))
  // Réglages enregistrés et, serveur en marche, appliqués aussitôt.
  const apply = (patch) => {
    update(patch)
    if (status.running) live(() => api.update(patch))
  }
  const props = { api, status, config, update, busy, run, error, setError, live }

  return (
    <div className="-mr-2 flex min-h-0 flex-1 flex-col gap-4 overflow-auto pr-2">
      <EndpointCard id="mcp.server.endpoint" title={t('mcp.server.title')} {...props} />
      <InfoCard config={config} apply={apply} />
      <CatalogCard config={config} apply={apply} calls={status.calls} />
      <ActivityCards id="mcp.server" api={api} status={status} />
    </div>
  )
}
