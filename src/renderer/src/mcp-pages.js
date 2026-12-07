import { useMemo } from 'react'
import { faCube } from '@fortawesome/free-solid-svg-icons'
import { serverPageId, useMcpServers } from './mcp-servers'
import McpServerPage from './pages/mcp/McpServerPage'
import { serverTarget } from './pages/mcp/parts'

/**
 * Pages des serveurs MCP installés (`mcp-servers/<id>`, `props.serverId`), rangées dans la section
 * MCP après le module « Serveurs MCP » ; leur état (`state`) donne le point de la barre latérale.
 * Aucune page si le module est désactivé (`enabled` faux).
 */
export function useMcpPages(enabled) {
  const servers = useMcpServers()
  return useMemo(
    () =>
      enabled
        ? servers.map((s) => ({
            manifest: { id: serverPageId(s.id), name: s.name, description: serverTarget(s) },
            icon: faCube,
            Component: McpServerPage,
            props: { serverId: s.id },
            state: s.state,
            server: true
          }))
        : [],
    [servers, enabled]
  )
}

/** Groupes de la barre latérale avec les pages des serveurs dans le groupe `mcp`. */
export const withMcpGroup = (groups, pages) => groups.map((g) => (g.id === 'mcp' && pages.length ? { ...g, pages } : g))
