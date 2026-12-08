import { StatusCodes } from 'node-opcua'

/** Pages BrowseNext demandées au plus pour un nœud (garde-fou contre un serveur qui boucle). */
const MAX_PAGES = 1000

/**
 * Browse complet : un serveur peut ne renvoyer qu'une partie des références d'un nœud avec un point
 * de continuation (automates Siemens S7-1500 notamment, dont les blocs de données n'apparaissent
 * qu'après la première page) ; les pages suivantes sont demandées par BrowseNext et ajoutées.
 * `descriptions` : une description de Browse ou un tableau ; retourne un résultat ou un tableau de
 * résultats `{ statusCode, references }`.
 */
export async function browseComplete(session, descriptions) {
  if (!Array.isArray(descriptions)) return (await browseComplete(session, [descriptions]))[0]
  if (!descriptions.length) return []
  const results = (await session.browse(descriptions)).map((r) => ({
    statusCode: r.statusCode,
    references: [...(r.references ?? [])],
    continuationPoint: r.continuationPoint
  }))
  for (let page = 0; page < MAX_PAGES; page++) {
    const pending = results.filter((r) => r.continuationPoint?.length > 0)
    if (!pending.length) break
    const next = await session.browseNext(
      pending.map((r) => r.continuationPoint),
      false
    )
    pending.forEach((r, i) => {
      r.references.push(...(next[i]?.references ?? []))
      r.continuationPoint = next[i]?.continuationPoint
      if (next[i] && next[i].statusCode !== StatusCodes.Good) r.statusCode = next[i].statusCode
    })
  }
  // Points de continuation restants (garde-fou atteint) libérés côté serveur.
  const left = results.filter((r) => r.continuationPoint?.length > 0).map((r) => r.continuationPoint)
  if (left.length) await session.browseNext(left, true).catch(() => {})
  return results.map(({ statusCode, references }) => ({ statusCode, references }))
}
