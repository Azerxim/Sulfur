/**
 * Remplace `{{nom}}` par l'argument correspondant (objets en JSON, argument absent : chaîne vide).
 * `{{args}}` donne tous les arguments en JSON.
 */
export function fillTemplate(text, args = {}) {
  return String(text ?? '').replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, name) => {
    const value = name === 'args' ? args : args?.[name]
    if (value === undefined || value === null) return ''
    return typeof value === 'object' ? JSON.stringify(value) : String(value)
  })
}

/** Noms des arguments d'un prompt, saisis séparés par des virgules. */
export const promptArguments = (list) =>
  String(list ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
