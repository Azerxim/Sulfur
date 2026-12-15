import { S7Client } from './client'
import { S7PlusClient } from './plus/client'

/** Protocoles du client S7. */
export const CLIENT_PROTOCOLS = ['s7comm', 's7plus']

/**
 * Client S7 à deux protocoles : S7comm (adresses absolues, S7-300 à 1500) ou S7CommPlus (TLS 1.3,
 * accès symbolique, S7-1200 / 1500). Un seul est connecté à la fois : en ouvrir un ferme l'autre.
 * Chaque protocole garde ses réglages et ses surveillances ; l'état publié est celui du client S7comm
 * complété de `protocol` (protocole connecté) et de `plus` (état du client S7CommPlus).
 */
export class S7ClientHost {
  /**
   * `onData` / `onPlusData` : valeurs surveillées de chaque protocole ; `onWatches` /
   * `onPlusWatches` : listes de surveillances modifiées (enregistrées par le module).
   */
  constructor({
    onStatus = () => {},
    onData = () => {},
    onPlusData = () => {},
    onWatches = () => {},
    onPlusWatches = () => {}
  } = {}) {
    const changed = () => onStatus(this.status())
    this.classic = new S7Client({ onStatus: changed, onData, onWatches })
    this.plus = new S7PlusClient({ onStatus: changed, onData: onPlusData, onWatches: onPlusWatches })
  }

  /** Protocole connecté, ou null. */
  get protocol() {
    if (this.plus.connected) return 's7plus'
    return this.classic.socket ? 's7comm' : null
  }

  status() {
    const classic = this.classic.status()
    const protocol = this.protocol
    return { ...classic, connected: !!protocol, protocol, plus: this.plus.status() }
  }

  /** Connexion S7comm (le client S7CommPlus est déconnecté d'abord). */
  async connect(config) {
    await this.plus.disconnect()
    await this.classic.connect(config)
    return this.status()
  }

  /** Connexion S7CommPlus (le client S7comm est déconnecté d'abord). */
  async connectPlus(config) {
    await this.classic.disconnect()
    await this.plus.connect(config)
    return this.status()
  }

  async disconnect() {
    await this.classic.disconnect()
    await this.plus.disconnect()
    return this.status()
  }
}
