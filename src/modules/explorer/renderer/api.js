import { saveModuleSection } from '@azerxim/sulfur-sdk/ui'
import { instanceSection } from '@azerxim/sulfur-sdk'
import { OPEN_IN } from '../shared/constants'

/** Accès IPC au module Explorateur réseau du process principal. */
const invoke = (action, ...args) => window.sulfur.invoke(`explorer:${action}`, ...args)
const on = (event, listener) => window.sulfur.on(`explorer:${event}`, listener)

export const explorerApi = {
  checkTargets: (text) => invoke('targets:check', text),
  networks: () => invoke('networks'),
  start: (config) => invoke('scan:start', config),
  stop: () => invoke('scan:stop'),
  clear: () => invoke('scan:clear'),
  status: () => invoke('scan:status'),
  onStatus: (fn) => on('scan:status', fn)
}

/**
 * « Ouvrir dans… » : crée une instance (client, manager) dans le module du service, réglée sur
 * l'équipement, puis ouvre le module sur son onglet. Échoue si le module est désactivé.
 */
export async function openIn(device, service, onNavigate) {
  const target = OPEN_IN[service.id]
  if (!target) return
  const instance = await window.sulfur.invoke(
    `${service.id}:instances:create`,
    target.role,
    device.name || device.address
  )
  await saveModuleSection(service.id, instanceSection(target.section, instance.id), target.preset(device, service))
  try {
    localStorage.setItem(`sulfur:tab:${service.id}`, instance.id)
  } catch {
    // stockage indisponible : le module s'ouvre sur son dernier onglet
  }
  onNavigate?.(service.id)
}
