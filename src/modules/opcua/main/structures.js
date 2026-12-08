import {
  AttributeIds,
  BrowseDirection,
  DataType,
  DataTypeExtractStrategy,
  NodeClass,
  getExtraDataTypeManager,
  invalidateExtraDataTypeManager,
  promoteOpaqueStructure,
  resolveNodeId
} from 'node-opcua'
import { toPlain } from './serialize'
import { browseComplete } from './browse'
import { t } from '../shared/i18n'

/** Structure reçue mais non décodée par node-opcua (type inconnu ou description illisible). */
export const isOpaque = (value) => value?.constructor?.name === 'OpaqueStructure'

/** Variant contenant encore une structure non décodée (scalaire ou élément de tableau). */
export const hasOpaque = (variant) =>
  variant?.dataType === DataType.ExtensionObject &&
  (Array.isArray(variant.value) ? variant.value.some(isOpaque) : isOpaque(variant.value))

/** Propriétés d'une variable (EURange…) : hiérarchiques, mais pas des membres d'une structure. */
const HAS_PROPERTY = resolveNodeId('HasProperty').toString()

/** Niveaux de structures imbriquées lus membre par membre. */
const MAX_MEMBER_DEPTH = 8

/**
 * Autres façons de lire les descriptions de types du serveur, essayées une fois par session quand
 * celle choisie automatiquement par node-opcua ne permet pas de décoder une structure : dictionnaire
 * binaire OPC UA 1.03 (DataTypeDictionary), DataTypeDefinition 1.04, puis les deux.
 */
const STRATEGIES = [DataTypeExtractStrategy.Force103, DataTypeExtractStrategy.Force104, DataTypeExtractStrategy.Both]

/**
 * Décodage des structures propres à un serveur (UDT d'automates Siemens, types d'un modèle…) pour une
 * session cliente. node-opcua décode les structures reçues d'après les descriptions de types du
 * serveur ; s'il n'y parvient pas, la valeur reste opaque (octets). On essaie alors les autres
 * descriptions de types, puis on reconstitue la valeur à partir des variables membres que beaucoup de
 * serveurs exposent sous la variable structurée (S7-1500 : un nœud par membre d'UDT).
 */
export class StructureDecoder {
  /** Promesse de la nouvelle lecture des descriptions de types (une seule fois par session). */
  retried = null
  /** Dernière erreur rencontrée en lisant les descriptions de types. */
  error = null
  /** Variable -> membres [{ nodeId, name }] */
  memberCache = new Map()

  constructor(session) {
    this.session = session
  }

  /** Décode les structures encore opaques de `dataValues` ({ value: Variant }), sur place. */
  async promote(dataValues) {
    const pending = () => dataValues.filter((dv) => hasOpaque(dv?.value))
    if (!pending().length) return
    await promoteOpaqueStructure(this.session, pending()).catch((err) => (this.error = err.message))
    if (!pending().length) return
    this.retried ??= this.retry(pending())
    await this.retried
    if (pending().length) await promoteOpaqueStructure(this.session, pending()).catch(() => {})
  }

  /** Relit les descriptions de types avec chaque autre stratégie, jusqu'à décoder `dataValues`. */
  async retry(dataValues) {
    for (const strategy of STRATEGIES) {
      try {
        await invalidateExtraDataTypeManager(this.session)
        await getExtraDataTypeManager(this.session, strategy)
        await promoteOpaqueStructure(this.session, dataValues)
        if (!dataValues.some((dv) => hasOpaque(dv.value))) return
      } catch (err) {
        this.error = err.message
      }
    }
    // Aucune ne convient : retour au choix automatique.
    await invalidateExtraDataTypeManager(this.session).catch(() => {})
  }

  /** Raison pour laquelle une structure n'a pas pu être décodée (pour l'afficher). */
  async diagnose(variant) {
    const opaque = Array.isArray(variant?.value) ? variant.value.find(isOpaque) : variant?.value
    if (!isOpaque(opaque)) return null
    try {
      const manager = await getExtraDataTypeManager(this.session)
      await manager.getExtensionObjectConstructorFromBinaryEncodingAsync(opaque.nodeId)
      return t('opcua.errors.structDecode', { encoding: opaque.nodeId.toString(), details: this.error ?? '' })
    } catch (err) {
      return t('opcua.errors.structDecode', { encoding: opaque.nodeId.toString(), details: err.message ?? '' })
    }
  }

  /** Constructeur d'un type structuré, en relisant au besoin les descriptions de types. */
  async constructorFor(dataTypeId) {
    const nodeId = resolveNodeId(dataTypeId)
    try {
      return await this.session.getExtensionObjectConstructor(nodeId)
    } catch (err) {
      for (const strategy of STRATEGIES) {
        try {
          await invalidateExtraDataTypeManager(this.session)
          await getExtraDataTypeManager(this.session, strategy)
          return await this.session.getExtensionObjectConstructor(nodeId)
        } catch {
          // stratégie suivante
        }
      }
      await invalidateExtraDataTypeManager(this.session).catch(() => {})
      throw err
    }
  }

  /** Variables membres d'une variable structurée : [{ nodeId, name }] (vide s'il n'y en a pas). */
  async members(nodeId) {
    const key = String(nodeId)
    if (!this.memberCache.has(key)) {
      const result = await browseComplete(this.session, {
        nodeId: key,
        browseDirection: BrowseDirection.Forward,
        referenceTypeId: 'HierarchicalReferences',
        includeSubtypes: true,
        nodeClassMask: NodeClass.Variable,
        resultMask: 63
      })
      this.memberCache.set(
        key,
        (result.references ?? [])
          .filter((ref) => ref.referenceTypeId.toString() !== HAS_PROPERTY)
          .map((ref) => ({ nodeId: ref.nodeId.toString(), name: ref.browseName.name ?? ref.displayName.text }))
      )
    }
    return this.memberCache.get(key)
  }

  /**
   * Valeur d'une variable structurée reconstituée à partir de ses membres : { [membre]: valeur }, ou
   * undefined si elle n'en a pas. Les membres eux-mêmes structurés sont décodés de la même façon.
   */
  async readMembers(nodeId, depth = 0) {
    const members = await this.members(nodeId)
    if (!members.length) return undefined
    const values = await this.session.read(members.map((m) => ({ nodeId: m.nodeId, attributeId: AttributeIds.Value })))
    await this.promote(values)
    const result = {}
    for (const [i, member] of members.entries()) {
      const variant = values[i].value
      const nested =
        hasOpaque(variant) && depth < MAX_MEMBER_DEPTH ? await this.readMembers(member.nodeId, depth + 1) : undefined
      result[member.name] = nested ?? toPlain(variant?.value)
    }
    return result
  }
}
