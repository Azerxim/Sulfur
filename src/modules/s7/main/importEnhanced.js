/**
 * Reprise des réglages du module externe « Siemens S7 Enhanced » (0.1 / 0.2), désormais intégré au
 * module Siemens S7 : faite une fois, à l'activation, si sa configuration existe.
 *
 *  - Automate simulé S7CommPlus → automate S7 avec S7CommPlus activé (même port, protection,
 *    identité). Ses blocs deviennent des DB « optimisés » (accès symbolique seulement, comme avant) ;
 *    ses variables, des points dont l'adresse interne suit la disposition standard Siemens
 *    (booléens bit à bit, valeurs de 2 octets ou plus et tableaux alignés sur un mot).
 *  - Client S7CommPlus → client S7 en S7CommPlus, avec ses réglages, sa requête et ses surveillances.
 *
 * Les instances reprises sont nommées « <nom> (S7CommPlus) ». Les points du module externe
 * (`s7-enhanced/…`) utilisés par des flux ou des courbes ne sont pas renommés.
 */
import { randomBytes } from 'crypto'
import { INSTANCES_SECTION, instanceSection, instancesOf, migrateToInstances } from '@azerxim/sulfur-sdk'
import { DATA_TYPES, DEFAULT_IDENTITY, DEFAULT_SERVER_CONFIG, STRING_TYPES } from '../shared/constants'
import { typeSize } from '../shared/address'

/** Section de la configuration S7 qui marque une reprise déjà faite. */
export const IMPORT_MARKER = 's7EnhancedImport'

const SUFFIX = ' (S7CommPlus)'
const AREAS = ['I', 'Q', 'M']

/** Disposition standard : adresse de chaque variable, taille finale de chaque bloc ou zone. */
function layout(variables) {
  const cursors = new Map() // bloc → { byte, bit }
  const addresses = new Map()
  const align = (c) => {
    if (c.bit) {
      c.byte++
      c.bit = 0
    }
    if (c.byte % 2) c.byte++
  }
  for (const v of variables) {
    const block = String(v.block ?? '').toUpperCase()
    if (!cursors.has(block)) cursors.set(block, { byte: 0, bit: 0 })
    const c = cursors.get(block)
    const count = Number(v.count) || 0
    let byte
    let bit = null
    if (v.dataType === 'Bool' && !count) {
      byte = c.byte
      bit = c.bit
      if (++c.bit === 8) {
        c.byte++
        c.bit = 0
      }
    } else {
      // Octets seuls : sans alignement ; autres types, tableaux et chaînes : sur un mot.
      if (c.bit) {
        c.byte++
        c.bit = 0
      }
      const single = !count && !STRING_TYPES.includes(v.dataType) && DATA_TYPES[v.dataType] === 1
      if (!single) align(c)
      byte = c.byte
      if (v.dataType === 'Bool') {
        bit = 0
        c.byte += Math.ceil(count / 8)
      } else {
        c.byte += typeSize(v.dataType, v.length) * (count || 1)
      }
    }
    addresses.set(v.id, { block, byte, bit })
  }
  const sizes = new Map([...cursors].map(([block, c]) => [block, c.byte + (c.bit ? 1 : 0)]))
  return { addresses, sizes }
}

/** Texte d'adresse S7 d'une variable placée. */
function addressText({ block, byte, bit }) {
  const db = /^DB(\d+)$/.exec(block)
  if (db) return bit === null ? `DB${db[1]}.DBB${byte}` : `DB${db[1]}.DBX${byte}.${bit}`
  return bit === null ? `${block}B${byte}` : `${block}${byte}.${bit}`
}

/** Version de l'identité S7 (« V3.1.0 ») depuis le firmware S7CommPlus (« V3.1 »). */
const versionOf = (firmware) => {
  const m = /^V?(\d+)\.(\d+)(?:\.(\d+))?/i.exec(String(firmware ?? ''))
  return m ? `V${m[1]}.${m[2]}.${m[3] ?? 0}` : DEFAULT_IDENTITY.version
}

/** Automate S7 (configuration) depuis un automate simulé S7CommPlus. */
export function serverFromEnhanced(old = {}) {
  const variables = (old.variables ?? []).filter((v) => DATA_TYPES[v.dataType] !== undefined)
  const { addresses, sizes } = layout(variables)
  const areaSize = (area) => Math.max(DEFAULT_SERVER_CONFIG.sizes[area], sizes.get(area) ?? 0)
  return {
    ...DEFAULT_SERVER_CONFIG,
    host: old.host ?? DEFAULT_SERVER_CONFIG.host,
    port: Number(old.port) || DEFAULT_SERVER_CONFIG.port,
    updateRate: Number(old.updateRate) || DEFAULT_SERVER_CONFIG.updateRate,
    readOnly: !!old.readOnly,
    pduSize: 960,
    sizes: Object.fromEntries(AREAS.map((area) => [area, areaSize(area)])),
    identity: {
      ...DEFAULT_IDENTITY,
      ...(old.identity?.orderCode ? { orderCode: old.identity.orderCode } : {}),
      ...(old.identity?.name ? { moduleName: old.identity.name } : {}),
      version: versionOf(old.identity?.firmware)
    },
    plus: {
      enabled: true,
      protection: { level: old.protection?.level ?? 'full', password: old.protection?.password ?? '' }
    },
    dbs: (old.blocks ?? []).map((b) => {
      const number = Number(b.number)
      const size = sizes.get(`DB${number}`) ?? 0
      return { number, name: String(b.name ?? ''), size: Math.max(2, size + (size % 2)), optimized: true }
    }),
    points: variables.map((v) => ({
      id: v.id,
      name: v.name,
      address: addressText(addresses.get(v.id)),
      dataType: v.dataType,
      ...(STRING_TYPES.includes(v.dataType) ? { length: Number(v.length) || 32 } : {}),
      ...(Number(v.count) ? { count: Number(v.count) } : {}),
      ...(v.readOnly ? { readOnly: true } : {}),
      initialValue: v.initialValue ?? '',
      simulation: v.simulation ?? 'none',
      period: v.period ?? 1000,
      min: v.min ?? 0,
      max: v.max ?? 100
    }))
  }
}

/**
 * Sections à écrire dans la configuration S7 pour reprendre la configuration `old` du module
 * externe, ou null s'il n'y a rien à reprendre ou si c'est déjà fait. `current` : configuration S7.
 * Retourne { sections: { <section>: valeur }, summary: { servers, clients } }.
 */
export function importEnhanced(old, current = {}) {
  if (!old || current[IMPORT_MARKER]) return null
  // Configuration 0.1 (automate et client uniques) : convertie en instances d'abord.
  const config = migrateToInstances(old, {
    server: { sections: ['server'], name: 'S7-1500 1' },
    client: { sections: ['client', 'clientRequest', 'watches'], name: 'Client 1' }
  })
  const previous = instancesOf(current)
  const taken = new Set(previous.map((i) => i.id))
  const newId = (role) => {
    let id
    do id = `${role}-${randomBytes(3).toString('hex')}`
    while (taken.has(id))
    taken.add(id)
    return id
  }
  const sections = {}
  const added = []
  for (const instance of instancesOf(config)) {
    const id = newId(instance.role)
    const name = `${instance.name}${SUFFIX}`.slice(0, 64)
    if (instance.role === 'server') {
      sections[instanceSection('server', id)] = serverFromEnhanced(config[instanceSection('server', instance.id)])
    } else if (instance.role === 'client') {
      sections[instanceSection('clientProtocol', id)] = 's7plus'
      const pick = (section) => config[instanceSection(section, instance.id)]
      if (pick('client')) sections[instanceSection('plusClient', id)] = { ...pick('client'), password: '' }
      if (pick('clientRequest')) sections[instanceSection('plusClientRequest', id)] = pick('clientRequest')
      if (pick('watches')) sections[instanceSection('plusWatches', id)] = pick('watches')
    } else continue
    added.push({ id, role: instance.role, name })
  }
  const summary = {
    servers: added.filter((i) => i.role === 'server').length,
    clients: added.filter((i) => i.role === 'client').length
  }
  sections[IMPORT_MARKER] = { date: new Date().toISOString(), ...summary }
  if (added.length) sections[INSTANCES_SECTION] = [...previous, ...added]
  return { sections, summary }
}
