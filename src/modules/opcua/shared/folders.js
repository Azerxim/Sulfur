/**
 * Dossiers du serveur OPC UA. Variables, méthodes et alarmes ont un dossier facultatif (`folder`) :
 * chemin sous Objects, segments séparés par « / » (« Ligne1/Moteur »). Vide : directement sous Objects.
 *
 * NodeId : `s=<segment>….<nom>`, celui d'un dossier `s=<segment>…`. Deux éléments, ou un élément et
 * un dossier, ne peuvent donc pas aboutir au même NodeId (voir nameConflicts).
 */

/** Segments d'un chemin de dossier (espaces superflus et segments vides retirés). */
export const folderSegments = (folder) =>
  String(folder ?? '')
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean)

/** Chemin normalisé (« Ligne1/Moteur »), vide pour un élément placé directement sous Objects. */
export const normalizeFolder = (folder) => folderSegments(folder).join('/')

/**
 * Configuration d'une version antérieure, où tout était rangé dans un dossier racine (`rootFolder`) :
 * ce dossier devient le début du chemin de chaque élément, si bien que les NodeId ne changent pas
 * (`s=Simulation.Temperature`). Retourne la configuration inchangée sans `rootFolder`.
 */
export function liftRootFolder(config) {
  if (!config || typeof config !== 'object' || !('rootFolder' in config)) return config
  const { rootFolder, ...rest } = config
  const root = normalizeFolder(rootFolder)
  const lift = (items) =>
    Array.isArray(items)
      ? items.map((item) => ({ ...item, folder: normalizeFolder(`${root}/${item.folder ?? ''}`) }))
      : items
  for (const list of ['variables', 'methods', 'alarms']) if (list in rest) rest[list] = lift(rest[list])
  return rest
}

/** Chemin complet d'un élément : « Ligne1/Moteur/Vitesse ». */
export const itemPath = (item) => [...folderSegments(item.folder), item.name ?? ''].join('/')

/** Identifiant (chaîne du NodeId) d'un élément ou d'un dossier : segments joints par « . ». */
export const nodeKey = (segments) => segments.join('.')

/**
 * Éléments en conflit (identifiants) : même NodeId qu'un autre élément (même nom dans le même dossier)
 * ou qu'un dossier (variable « Moteur » à côté du dossier « Moteur »).
 */
export function nameConflicts(items) {
  const count = new Map()
  const folders = new Set()
  const keys = items.map((item) => {
    const segments = folderSegments(item.folder)
    for (let i = 1; i <= segments.length; i++) folders.add(nodeKey(segments.slice(0, i)))
    const key = nodeKey([...segments, item.name ?? ''])
    count.set(key, (count.get(key) ?? 0) + 1)
    return key
  })
  const conflicts = new Set()
  items.forEach((item, i) => {
    if (count.get(keys[i]) > 1 || folders.has(keys[i])) conflicts.add(item.id)
  })
  return conflicts
}
