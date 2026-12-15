import { join } from 'path'
import { EXPLORER_MODULE } from '../shared/constants'
import { PRIVATE_NETWORKS } from '@azerxim/sulfur-sdk'
import { PkiStore } from '@modules/opcua/main/pki'
import '../shared/locales'
import { localNetworks, parseTargets } from './targets'
import { Scanner } from './scanner'

let scanner = null

/**
 * Partie "main" du module Explorateur réseau. Canaux : `explorer:targets:check`,
 * `explorer:networks`, `explorer:scan:start` (réglages), `explorer:scan:stop`,
 * `explorer:scan:clear`, `explorer:scan:status` ; événement `explorer:scan:status`.
 *
 * Les cibles sont limitées aux réseaux privés (RFC 1918) et toujours revérifiées ici : l'interface
 * ne transmet que la saisie, jamais une liste d'adresses. L'identification se limite à des
 * requêtes de lecture (identification Modbus, listes d'état S7, FindServers OPC UA…).
 */
export const explorerMainModule = {
  manifest: EXPLORER_MODULE,

  activate(ctx) {
    scanner = new Scanner({
      // Certificat du client OPC UA de l'explorateur (identification des serveurs OPC UA).
      opcuaPki: new PkiStore(join(ctx.dataDir, 'pki', 'opcua')),
      onStatus: (status) => ctx.emit('scan:status', status)
    })

    /** Adresses désignées par la saisie : nombre, première et dernière. */
    ctx.handle('targets:check', async (text) => {
      const addresses = await parseTargets(text)
      return {
        count: addresses.length,
        first: addresses[0],
        last: addresses.at(-1)
      }
    })
    ctx.handle('networks', () => ({
      private: PRIVATE_NETWORKS.map((n) => n.cidr),
      local: localNetworks()
    }))
    ctx.handle('scan:start', (config) => scanner.start(config))
    ctx.handle('scan:stop', () => scanner.stop())
    ctx.handle('scan:clear', () => scanner.clear())
    ctx.handle('scan:status', () => scanner.status())
  },

  /** Recherche en cours. */
  busy() {
    return !!scanner?.running
  },

  async deactivate() {
    await scanner?.dispose()
    scanner = null
  }
}
