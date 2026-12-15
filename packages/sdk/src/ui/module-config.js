import { useEffect, useRef, useState } from 'react'
import { withDefaults } from '../config.js'

/**
 * Configurations enregistrées des modules, côté interface (cache partagé par l'application et les
 * modules : une seule instance du SDK).
 * Chargées une fois avant le premier rendu (`loadModuleConfigs`), puis lues de façon synchrone par
 * `usePersistentState` pour initialiser les panneaux sans attente ni clignotement.
 */
const configs = {}
/** Abonnés aux remplacements de configuration (import, réinitialisation). */
const listeners = new Set()

/** Délai avant d'enregistrer une modification (saisie au clavier). */
const SAVE_DELAY = 300
const pending = new Map()

export async function loadModuleConfigs(moduleIds) {
  await Promise.all(
    moduleIds.map(async (id) => {
      try {
        configs[id] = (await window.sulfur.invoke(`${id}:config:load`)) ?? {}
      } catch {
        configs[id] = {}
      }
    })
  )
}

function save(moduleId, section, value) {
  configs[moduleId] = { ...configs[moduleId], [section]: value }
  window.sulfur.invoke(`${moduleId}:config:save`, section, value).catch((err) => console.error(err))
}

/**
 * Enregistre aussitôt la section `section` de la configuration d'un module (le sien ou un autre) :
 * le panneau qui la lit avec `usePersistentState` s'ouvre sur cette valeur. Sert à préparer une
 * instance créée pour un autre module (ex. client réglé sur un équipement trouvé). Retourne la
 * promesse de l'enregistrement.
 */
export function saveModuleSection(moduleId, section, value) {
  const key = `${moduleId}:${section}`
  clearTimeout(pending.get(key)?.timer)
  pending.delete(key)
  configs[moduleId] = { ...configs[moduleId], [section]: value }
  return window.sulfur.invoke(`${moduleId}:config:save`, section, value)
}

/** Enregistre immédiatement les modifications en attente (fermeture de la fenêtre). */
export function flushModuleConfigs() {
  for (const [key, { timer, send }] of pending) {
    clearTimeout(timer)
    pending.delete(key)
    send()
  }
}

window.addEventListener('beforeunload', flushModuleConfigs)

/**
 * Remplace les configurations de modules (déjà enregistrées par le process principal) et met à jour
 * l'interface (import d'un fichier, réinitialisation). Réservé à l'application.
 */
export function replaceModuleConfigs(modules) {
  for (const [id, config] of Object.entries(modules)) {
    for (const key of pending.keys()) {
      if (key.startsWith(`${id}:`)) {
        clearTimeout(pending.get(key).timer)
        pending.delete(key)
      }
    }
    configs[id] = config
  }
  for (const fn of listeners) fn(modules)
}

/** Abonnement aux remplacements de configuration (import, réinitialisation) : `fn(modules)`. */
export function onModuleConfigsReplaced(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/**
 * Réglages d'une instance supprimée (sections `<section>:<id>`) retirés du cache, enregistrements
 * en attente compris : ils ne sont pas réécrits après la suppression.
 */
export function forgetInstanceSections(moduleId, instanceId) {
  const suffix = `:${instanceId}`
  for (const key of [...pending.keys()]) {
    if (key.startsWith(`${moduleId}:`) && key.endsWith(suffix)) {
      clearTimeout(pending.get(key).timer)
      pending.delete(key)
    }
  }
  if (!configs[moduleId]) return
  configs[moduleId] = Object.fromEntries(
    Object.entries(configs[moduleId]).filter(([section]) => !section.endsWith(suffix))
  )
}

/**
 * État React enregistré dans la configuration du module (section `section`) et restauré au démarrage.
 *  - `defaults` : valeur par défaut, complétée par la valeur enregistrée (voir `withDefaults`) ;
 *  - `persist(value)` : valeur réellement enregistrée (ex. sans les secrets).
 */
export function usePersistentState(moduleId, section, defaults, { persist = (v) => v } = {}) {
  const [value, setValue] = useState(() => withDefaults(defaults, configs[moduleId]?.[section]))
  const persistRef = useRef(persist)
  persistRef.current = persist
  const first = useRef(true)
  const defaultsRef = useRef(defaults)
  defaultsRef.current = defaults

  // Configuration remplacée (import) : la nouvelle valeur est reprise telle quelle.
  useEffect(() => {
    const onReplace = (modules) => {
      if (moduleId in modules) setValue(withDefaults(defaultsRef.current, modules[moduleId]?.[section]))
    }
    listeners.add(onReplace)
    return () => listeners.delete(onReplace)
  }, [moduleId, section])

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const key = `${moduleId}:${section}`
    clearTimeout(pending.get(key)?.timer)
    const send = () => {
      pending.delete(key)
      save(moduleId, section, persistRef.current(value))
    }
    pending.set(key, { timer: setTimeout(send, SAVE_DELAY), send })
  }, [moduleId, section, value])

  return [value, setValue]
}
