import { useEffect, useState } from 'react'

const MAX_LOG = 300

/**
 * Pilotage IA tenu par le process principal (service `ai-control`) : réglages, état du serveur MCP
 * et défauts injectés, suivis en direct, et journal des requêtes.
 */
export function useAiControl() {
  const [state, setState] = useState(null)
  const [logs, setLogs] = useState([])

  useEffect(() => {
    const api = window.sulfur
    if (!api) return
    let active = true
    api
      .invoke('ai-control:state')
      .then((s) => active && setState(s))
      .catch(() => {})
    api
      .invoke('ai-control:logs')
      .then((l) => active && setLogs(l))
      .catch(() => {})
    const offStatus = api.on('ai-control:status', setState)
    const offLog = api.on('ai-control:log', (entry) => setLogs((l) => [...l.slice(-(MAX_LOG - 1)), entry]))
    return () => {
      active = false
      offStatus()
      offLog()
    }
  }, [])

  const invoke = (action, ...args) => window.sulfur.invoke(`ai-control:${action}`, ...args)
  return {
    state,
    logs,
    /** Réglages enregistrés et appliqués (démarrage, arrêt ou redémarrage du serveur) ; lève une erreur traduite. */
    setSettings: async (patch) => setState(await invoke('setSettings', patch)),
    clearFaults: async (id) => setState(await invoke('clearFaults', id ?? null)),
    clearLogs: async () => setLogs(await invoke('clearLogs')),
    preview: () => invoke('preview')
  }
}
