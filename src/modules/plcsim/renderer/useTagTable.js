import { useCallback, useEffect, useState } from 'react'
import { usePersistentState } from '@azerxim/sulfur-sdk/ui'
import { plcsimApi } from './api'

/**
 * Table des variables de l'instance choisie, partagée par les onglets Variables et Bulk : lue une
 * fois, gardée par le process principal (reprise à l'ouverture du module ou au changement
 * d'instance), oubliée quand l'instance est mise hors tension.
 */
export function useTagTable(instance) {
  const [options, setOptions] = usePersistentState('plcsim', 'tagTable', { hmiOnly: true })
  const [table, setTable] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const ref = instance?.ref ?? null
  const off = !instance || instance.state === 'Off'

  useEffect(() => {
    let cancelled = false
    setTable(null)
    setError(null)
    if (ref && !off)
      plcsimApi
        .tags(ref, { cachedOnly: true })
        .then((cached) => !cancelled && setTable(cached))
        .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [ref, off])

  const load = useCallback(async () => {
    if (!ref) return
    setLoading(true)
    setError(null)
    try {
      setTable(await plcsimApi.tags(ref, { hmiOnly: options.hmiOnly }))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [ref, options.hmiOnly])

  return {
    table,
    tags: table?.tags ?? null,
    loading,
    error,
    clearError: () => setError(null),
    load,
    hmiOnly: options.hmiOnly,
    setHmiOnly: (hmiOnly) => setOptions((o) => ({ ...o, hmiOnly }))
  }
}
