import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faMagnifyingGlass } from '@fortawesome/free-solid-svg-icons'
import { Icon, StatusDot } from '@azerxim/sulfur-sdk/ui'
import { useI18n, useManifestText } from '../preferences'
import { useModuleActivity } from '../activity'
import { ServerStateDot } from '../pages/mcp/parts'

/** Raccourci de la palette de commandes, tel qu'il s'écrit sur ce système. */
export const PALETTE_SHORTCUT = /Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'

/** Page de l'application : icône et nom. */
function PageItem({ item: { manifest, icon }, active, onSelect }) {
  const text = useManifestText()
  return (
    <button
      onClick={() => onSelect(manifest.id)}
      aria-current={active ? 'page' : undefined}
      className={`flex h-8 items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-colors ${
        active ? 'bg-ink-850 font-medium text-slate-100' : 'text-slate-400 hover:bg-ink-850 hover:text-slate-200'
      }`}
    >
      <Icon icon={icon} className={`size-4 ${active ? 'text-sulfur-400' : ''}`} />
      {text(manifest).name}
    </button>
  )
}

/** Module : point d'activité (plein en marche, creux à l'arrêt), nom et port du serveur en marche. */
function ModuleItem({ manifest, activity, active, onSelect }) {
  const text = useManifestText()
  return (
    <button
      onClick={() => onSelect(manifest.id)}
      aria-current={active ? 'page' : undefined}
      className={`flex h-7 items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-colors ${
        active ? 'bg-ink-850 font-medium text-slate-100' : 'text-slate-400 hover:bg-ink-850 hover:text-slate-200'
      }`}
    >
      <StatusDot on={activity.active} />
      <span className="min-w-0 flex-1 truncate">{text(manifest).name}</span>
      {activity.port && <span className="font-mono text-[11px] font-normal text-slate-500">{activity.port}</span>}
    </button>
  )
}

/**
 * Page de l'application rangée dans un groupe (section MCP) : la page de gestion, avec le nombre de
 * serveurs en marche, puis chaque serveur en retrait, avec son état.
 */
function GroupPageItem({ page, active, onSelect }) {
  const text = useManifestText()
  return (
    <button
      onClick={() => onSelect(page.manifest.id)}
      aria-current={active ? 'page' : undefined}
      title={page.manifest.description}
      className={`flex h-7 items-center gap-2.5 rounded-md text-left text-[13px] transition-colors ${
        page.server ? 'pr-2.5 pl-6' : 'px-2.5'
      } ${active ? 'bg-ink-850 font-medium text-slate-100' : 'text-slate-400 hover:bg-ink-850 hover:text-slate-200'}`}
    >
      {page.server ? (
        <ServerStateDot state={page.state} />
      ) : (
        <Icon icon={page.icon} className={`size-3.5 ${active ? 'text-sulfur-400' : ''}`} />
      )}
      <span className="min-w-0 flex-1 truncate">{text(page.manifest).name}</span>
      {!page.server && page.running > 0 && (
        <span className="font-mono text-[11px] font-normal text-slate-500">{page.running}</span>
      )}
    </button>
  )
}

/**
 * Barre latérale : recherche (palette de commandes), accueil, modules par groupe avec leur activité
 * (et les pages rangées dans un groupe : section MCP), puis les autres pages de l'application en
 * pied de barre.
 */
export default function Sidebar({ groups, pages = [], activeId, onSelect, onSearch }) {
  const { t } = useI18n()
  const activity = useModuleActivity()
  const [home, ...others] = pages

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-ink-800 bg-ink-900">
      <button
        onClick={() => onSelect('home')}
        title={t('home.name')}
        className="mx-2.5 mt-3 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-ink-850"
      >
        <div className="grid size-8 place-items-center rounded-lg bg-sulfur-400 font-bold text-on-accent">S</div>
        <div>
          <div className="text-sm font-semibold text-slate-100">Sulfur</div>
          <div className="text-[11px] text-slate-500">{t('app.tagline')}</div>
        </div>
      </button>

      <button
        onClick={onSearch}
        className="mx-2.5 mt-3 mb-2 flex h-8 items-center gap-2 rounded-lg border border-ink-800 bg-ink-950 px-2.5 text-left text-[13px] text-slate-500 transition-colors hover:border-ink-700 hover:text-slate-400"
      >
        <FontAwesomeIcon icon={faMagnifyingGlass} className="size-3.5" />
        <span className="flex-1">{t('app.search')}</span>
        <kbd className="rounded border border-ink-800 px-1.5 font-mono text-[10px]">{PALETTE_SHORTCUT}</kbd>
      </button>

      {home && (
        <nav className="flex flex-col px-2.5">
          <PageItem item={home} active={home.manifest.id === activeId} onSelect={onSelect} />
        </nav>
      )}

      <nav className="mt-3 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2.5 pb-3">
        {groups.map((group) => {
          const servers = (group.pages ?? []).filter((p) => p.server)
          const running =
            group.modules.filter((m) => activity(m.manifest.id).active).length +
            servers.filter((p) => p.state === 'running').length
          const total = group.modules.length + servers.length
          return (
            <div key={group.id} className="flex flex-col gap-px">
              <div className="flex items-center justify-between gap-2 px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                <span className="truncate">{t(`app.groups.${group.id}`)}</span>
                {running > 0 && (
                  <span className="font-mono font-normal tracking-normal">
                    {running}/{total}
                  </span>
                )}
              </div>
              {group.modules.map(({ manifest }) => (
                <ModuleItem
                  key={manifest.id}
                  manifest={manifest}
                  activity={activity(manifest.id)}
                  active={manifest.id === activeId}
                  onSelect={onSelect}
                />
              ))}
              {(group.pages ?? []).map((page) => (
                <GroupPageItem
                  key={page.manifest.id}
                  page={page}
                  active={page.manifest.id === activeId}
                  onSelect={onSelect}
                />
              ))}
            </div>
          )
        })}
      </nav>

      <nav className="flex flex-col gap-px border-t border-ink-800 px-2.5 py-2">
        {others.map((p) => (
          <PageItem key={p.manifest.id} item={p} active={p.manifest.id === activeId} onSelect={onSelect} />
        ))}
      </nav>
    </aside>
  )
}
