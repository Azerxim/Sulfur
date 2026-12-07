import { useMemo, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronDown, faChevronRight, faCrosshairs } from '@fortawesome/free-solid-svg-icons'
import { Button } from '@azerxim/sulfur-sdk/ui'
import { buildTree } from '../shared/tags'
import { t } from '../shared/i18n'

/** Enfants affichés d'un nœud, puis par tranche (« Afficher plus »). */
const PAGE = 200
/** Sous ce nombre de variables, l'arborescence s'ouvre entièrement. */
const AUTO_EXPAND = 150

/** Adresse d'une variable de la table : %I0.1, %MW10, DB1.DBX2.0… (indicative). */
export function tagAddress(tag) {
  const area = { Input: 'I', Output: 'Q', Marker: 'M', DataBlock: 'DB', Counter: 'C', Timer: 'T' }[tag.area]
  if (!area) return ''
  return tag.primitive === 'Bool' ? `${area} ${tag.offset}.${tag.bit}` : `${area} ${tag.offset}`
}

/** Lignes visibles : nœuds ouverts parcourus en profondeur, enfants limités par tranche. */
function visibleRows(root, open, limits) {
  const rows = []
  const walk = (node, depth) => {
    const limit = limits[node.path] ?? PAGE
    node.children.slice(0, limit).forEach((child) => {
      rows.push({ node: child, depth })
      if (child.children.length && open(child)) walk(child, depth + 1)
    })
    if (node.children.length > limit) rows.push({ more: node, depth, rest: node.children.length - limit, limit })
  }
  walk(root, 0)
  return rows
}

/**
 * Arborescence des variables (blocs de données, structures, tableaux et leurs éléments).
 * `renderActions(tag)` : boutons d'une variable ; `onPick(node)` : choix d'un nœud ou d'une variable.
 */
export default function TagTree({ tags, renderActions, onPick, className = 'max-h-96' }) {
  const root = useMemo(() => buildTree(tags), [tags])
  const [toggled, setToggled] = useState({})
  const [limits, setLimits] = useState({})
  const expandAll = root.count <= AUTO_EXPAND
  const open = (node) => toggled[node.path] ?? (expandAll || (root.children.length === 1 && node === root.children[0]))
  const rows = useMemo(() => visibleRows(root, open, limits), [root, toggled, limits, expandAll]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!root.children.length) return null

  return (
    <div className={`overflow-auto rounded-md border border-ink-800 text-sm ${className}`}>
      {rows.map((row) => {
        if (row.more)
          return (
            <div
              key={`${row.more.path}#more`}
              className="border-t border-ink-800 py-1"
              style={{ paddingLeft: row.depth * 16 + 28 }}
            >
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setLimits((l) => ({ ...l, [row.more.path]: row.limit + PAGE }))}
              >
                {t('plcsim.tree.more', { count: row.rest })}
              </Button>
            </div>
          )
        const { node, depth } = row
        const branch = node.children.length > 0
        const isOpen = branch && open(node)
        return (
          <div
            key={node.path}
            className="group flex items-center gap-2 border-t border-ink-800 py-1 pr-2 first:border-t-0 hover:bg-ink-800/30"
            style={{ paddingLeft: depth * 16 + 8 }}
          >
            {branch ? (
              <button
                className="flex size-5 shrink-0 items-center justify-center text-slate-500 hover:text-slate-200"
                onClick={() => setToggled((s) => ({ ...s, [node.path]: !isOpen }))}
                aria-expanded={isOpen}
              >
                <FontAwesomeIcon icon={isOpen ? faChevronDown : faChevronRight} className="size-3" />
              </button>
            ) : (
              <span className="size-5 shrink-0" />
            )}
            <span
              className={`min-w-0 flex-1 truncate font-mono text-[13px] select-text ${
                node.tag ? 'text-slate-200' : 'text-slate-300'
              }`}
              title={node.path}
            >
              {node.label}
              {branch && (
                <span className="ml-2 font-sans text-xs text-slate-500">
                  {node.isArray
                    ? t('plcsim.tree.array', { count: node.children.length })
                    : t('plcsim.tree.count', { count: node.count })}
                </span>
              )}
            </span>
            {node.tag && (
              <>
                <span className="w-24 shrink-0 truncate text-xs text-slate-400">{node.tag.dataType}</span>
                <span className="w-24 shrink-0 truncate font-mono text-xs text-slate-500">{tagAddress(node.tag)}</span>
              </>
            )}
            {onPick && (
              <Button
                size="sm"
                variant="ghost"
                className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                title={t('plcsim.tree.pickHint')}
                onClick={() => onPick(node)}
              >
                <FontAwesomeIcon icon={faCrosshairs} className="size-3.5" /> {t('plcsim.tree.pick')}
              </Button>
            )}
            {node.tag && renderActions?.(node.tag)}
          </div>
        )
      })}
    </div>
  )
}
