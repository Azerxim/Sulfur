import { builtinManifest } from '@modules/builtin'

/**
 * Manifeste du module « Serveurs MCP » (serveurs MCP installés sur la machine), commun au process
 * principal (src/main/mcp-servers.js) et à l'interface (pages/mcp). Module de l'application, désactivé
 * par défaut : il s'active dans Paramètres → Modules.
 */
export const MCP_SERVERS_MODULE = builtinManifest({
  id: 'mcp-servers',
  name: 'Serveurs MCP',
  description: 'Serveurs MCP installés sur la machine : lancement, arrêt et test de leurs outils'
})
