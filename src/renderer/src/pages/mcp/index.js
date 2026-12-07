import { faPlug } from '@fortawesome/free-solid-svg-icons'
import { MCP_SERVERS_MODULE } from '@shared/mcp-servers'
import McpServersPage from './McpServersPage'

/**
 * Module « Serveurs MCP » de l'application (désactivé par défaut, Paramètres → Modules) : page de
 * gestion ; les pages de chaque serveur sont ajoutées à la section MCP par App (voir mcp-pages.js).
 */
export default {
  manifest: MCP_SERVERS_MODULE,
  icon: faPlug,
  Component: McpServersPage
}
