import {
  OPCUAClient,
  AttributeIds,
  BrowseDirection,
  ClientMonitoredItem,
  ClientSubscription,
  DataType,
  MessageSecurityMode,
  NodeClass,
  SecurityPolicy,
  TimestampsToReturn,
  UserTokenType,
  Variant,
  VariantArrayType,
  constructEventFilter,
  findBasicDataType,
  resolveNodeId
} from 'node-opcua'
import { t } from '../shared/i18n'
import { DEFAULT_CLIENT_SECURITY, FOLDER_MAX_DEPTH, FOLDER_MAX_VARIABLES } from '../shared/constants'
import { coerce, coerceArray, dataValueToPlain, parseList, toPlain } from './serialize'
import { StructureDecoder, hasOpaque } from './structures'
import { browseComplete } from './browse'
import { changedFields } from '../shared/flatten'

/** Changements conservés pour le visualiseur (les plus récents). */
export const MAX_CHANGES = 1000
/** Regroupement des changements avant leur envoi à l'interface (ms). */
const CHANGES_FLUSH = 200

/** Objet Server : source de tous les événements du serveur. */
const SERVER_OBJECT = 'i=2253'
/** ConditionType.ConditionRefresh : renvoie l'état courant des alarmes à l'abonnement. */
const CONDITION_TYPE = 'i=2782'
const CONDITION_REFRESH = 'i=3875'

/** Champs demandés pour chaque événement (clés des objets transmis à l'interface). */
const EVENT_FIELDS = {
  eventId: 'EventId',
  eventType: 'EventType',
  sourceName: 'SourceName',
  time: 'Time',
  message: 'Message',
  severity: 'Severity',
  conditionId: 'ConditionId',
  conditionName: 'ConditionName',
  active: 'ActiveState.Id',
  acked: 'AckedState.Id',
  retain: 'Retain'
}

const HISTORY_READ = 0x04

/** Propriétés d'une variable (EURange…) : hiérarchiques, mais pas des variables à surveiller. */
const HAS_PROPERTY = resolveNodeId('HasProperty').toString()
/** Dossiers parcourus par requête Browse. */
const BROWSE_BATCH = 50

/** Client OPC UA : connexion, navigation, lecture/écriture, abonnements, méthodes, historique et événements. */
export class SimulationClient {
  client = null
  session = null
  subscription = null
  monitored = new Map()
  /** Dernière valeur reçue par variable surveillée : nodeId -> { value, dataType, statusCode, … } */
  last = new Map()
  eventItem = null
  endpointUrl = null
  security = null
  certificateManager = null
  /** NodeId de type -> nom affiché (types de données, types d'événements). */
  names = new Map()
  /** Nœud surveillé -> chemin parcouru pour l'atteindre (« Simulation/Ligne1/Vitesse »), s'il est connu. */
  labels = new Map()
  /** Types d'alarmes et de conditions du serveur (ConditionType et ses sous-types), lus une fois. */
  conditionTypes = null
  /** Décodage des structures du serveur (voir ./structures), le temps de la session. */
  structures = null
  /** Nœud surveillé -> { next } : structure en cours de décodage, dernière valeur reçue entre-temps. */
  decoding = new Map()

  /** Changements des variables surveillées, du plus ancien au plus récent (voir recordChange). */
  changes = []
  /** Changements pas encore envoyés à l'interface. */
  pendingChanges = []
  changeTimer = null

  /** `onChanges(batch)` : changements des variables surveillées, regroupés (visualiseur). */
  constructor(pki, onStatus, onDataChange, onEvent = () => {}, onChanges = () => {}) {
    this.pki = pki
    this.onStatus = onStatus
    this.onDataChange = onDataChange
    this.onEvent = onEvent
    this.onChanges = onChanges
  }

  status() {
    return {
      connected: !!this.session,
      endpointUrl: this.endpointUrl,
      security: this.security && { mode: this.security.mode, policy: this.security.policy, auth: this.security.auth },
      monitored: [...this.monitored.keys()],
      labels: Object.fromEntries(this.labels),
      events: !!this.eventItem
    }
  }

  createClient(security, certificateManager) {
    const secure = security.mode !== 'None'
    return OPCUAClient.create({
      applicationName: 'Sulfur OPC UA Client',
      endpointMustExist: false,
      securityMode: MessageSecurityMode[security.mode],
      securityPolicy: secure ? SecurityPolicy[security.policy] : SecurityPolicy.None,
      clientCertificateManager: certificateManager,
      connectionStrategy: { maxRetry: 1, initialDelay: 500, maxDelay: 2000 }
    })
  }

  /** Liste les endpoints (mode / politique / authentifications) proposés par un serveur. */
  async discover(endpointUrl) {
    const cm = await this.pki.createManager(true)
    const client = this.createClient(DEFAULT_CLIENT_SECURITY, cm)
    try {
      await client.connect(endpointUrl)
      const endpoints = await client.getEndpoints()
      return endpoints.map((e) => ({
        endpointUrl: e.endpointUrl,
        mode: MessageSecurityMode[e.securityMode],
        policy: e.securityPolicyUri.split('#')[1] ?? 'None',
        securityLevel: e.securityLevel,
        userTokens: [...new Set((e.userIdentityTokens ?? []).map((token) => UserTokenType[token.tokenType]))]
      }))
    } finally {
      await client.disconnect().catch(() => {})
      await cm.dispose().catch(() => {})
    }
  }

  async connect(endpointUrl, options = {}) {
    if (this.session) await this.disconnect()
    const security = { ...DEFAULT_CLIENT_SECURITY, ...options }
    if (security.mode !== 'None' && !SecurityPolicy[security.policy]) {
      throw new Error(t('opcua.errors.choosePolicy'))
    }

    const cm = await this.pki.createManager(!!security.autoAcceptCertificates)
    const client = this.createClient(security, cm)
    client.on('connection_lost', () => this.onStatus({ ...this.status(), connected: false, lost: true }))
    client.on('connection_reestablished', () => this.onStatus(this.status()))

    const identity =
      security.auth === 'username'
        ? { type: UserTokenType.UserName, userName: security.username, password: security.password }
        : { type: UserTokenType.Anonymous }

    try {
      await client.connect(endpointUrl)
      this.session = await client.createSession(identity)
    } catch (err) {
      await client.disconnect().catch(() => {})
      await cm.dispose().catch(() => {})
      throw new Error(explain(err), { cause: err })
    }
    this.certificateManager = cm
    // Le mot de passe n'est pas conservé une fois la session ouverte.
    this.security = { ...security, password: undefined }
    this.client = client
    this.endpointUrl = endpointUrl
    this.structures = new StructureDecoder(this.session)

    this.subscription = ClientSubscription.create(this.session, {
      requestedPublishingInterval: 250,
      requestedLifetimeCount: 100,
      requestedMaxKeepAliveCount: 10,
      maxNotificationsPerPublish: 100,
      publishingEnabled: true,
      priority: 10
    })
    // Sans écouteur, une erreur de l'abonnement (connexion coupée) ferait tomber le process principal ;
    // la perte de connexion est déjà signalée par `connection_lost`.
    this.subscription.on('error', () => {})

    this.onStatus(this.status())
    return this.status()
  }

  async disconnect() {
    this.flushChanges()
    this.monitored.clear()
    this.last.clear()
    this.labels.clear()
    this.decoding.clear()
    this.structures = null
    this.conditionTypes = null
    this.eventItem = null
    this.names.clear()
    try {
      await this.subscription?.terminate()
      await this.session?.close()
      await this.client?.disconnect()
    } finally {
      this.subscription = null
      this.session = null
      this.client = null
      this.security = null
      await this.certificateManager?.dispose().catch(() => {})
      this.certificateManager = null
      this.onStatus(this.status())
    }
    return this.status()
  }

  requireSession() {
    if (!this.session) throw new Error(t('errors.notConnected'))
    return this.session
  }

  async browse(nodeId) {
    const result = await browseComplete(this.requireSession(), {
      nodeId,
      browseDirection: BrowseDirection.Forward,
      referenceTypeId: 'HierarchicalReferences',
      includeSubtypes: true,
      nodeClassMask: 0,
      resultMask: 63
    })
    // Refus du serveur (droits, nœud inconnu) : signalé plutôt qu'une branche vide.
    if (result.statusCode.isNotGood() && !result.references.length) {
      throw new Error(t('opcua.errors.browse', { nodeId: String(nodeId), status: result.statusCode.toString() }))
    }
    return (result.references ?? []).map((ref) => ({
      nodeId: ref.nodeId.toString(),
      browseName: ref.browseName.toString(),
      displayName: ref.displayName.text ?? ref.browseName.name,
      nodeClass: NodeClass[ref.nodeClass]
    }))
  }

  /** Nom d'un type (BrowseName), mis en cache pour la durée de la session. */
  async typeName(nodeId) {
    const key = nodeId.toString()
    if (!this.names.has(key)) {
      const dv = await this.requireSession().read({ nodeId, attributeId: AttributeIds.BrowseName })
      this.names.set(key, dv.value?.value?.name ?? key)
    }
    return this.names.get(key)
  }

  /** Type attendu par une variable ou un argument : { builtIn, array, dataTypeId, type (nom affiché) } */
  async typeInfo(dataTypeId, valueRank = -1) {
    const session = this.requireSession()
    const builtIn = DataType[await findBasicDataType(session, dataTypeId)]
    const array = valueRank >= 0
    return { builtIn, array, dataTypeId, type: `${await this.typeName(dataTypeId)}${array ? '[]' : ''}` }
  }

  /** Construit la valeur à écrire ou à passer en argument à partir de la saisie de l'utilisateur. */
  async toVariant(info, raw) {
    if (info.builtIn === 'ExtensionObject') {
      // Structure (champs imbriqués compris, en JSON) ou tableau de structures.
      const Constructor = await this.structures.constructorFor(info.dataTypeId)
      const build = (fields) => {
        if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
          throw new Error(t('opcua.errors.invalidStruct', { value: JSON.stringify(fields) }))
        }
        return new Constructor(fields)
      }
      const value = info.array ? parseList(raw).map((item) => build(parseJson(item))) : build(parseJson(raw))
      return new Variant({
        dataType: DataType.ExtensionObject,
        arrayType: info.array ? VariantArrayType.Array : VariantArrayType.Scalar,
        value
      })
    }
    return new Variant({
      dataType: DataType[info.builtIn],
      arrayType: info.array ? VariantArrayType.Array : VariantArrayType.Scalar,
      value: info.array ? coerceArray(raw, info.builtIn) : coerce(raw, info.builtIn)
    })
  }

  async read(nodeId) {
    const session = this.requireSession()
    const [value, description, accessLevel, dataType, valueRank] = await session.read(
      [
        AttributeIds.Value,
        AttributeIds.Description,
        AttributeIds.UserAccessLevel,
        AttributeIds.DataType,
        AttributeIds.ValueRank
      ].map((attributeId) => ({ nodeId, attributeId }))
    )
    const plain = await this.decodedPlain(nodeId, value)
    const typeId = dataType.value?.value
    const access = accessLevel.value?.value ?? 0
    return {
      nodeId,
      ...plain,
      dataType: typeId ? (await this.typeInfo(typeId, valueRank.value?.value ?? -1)).type : plain.dataType,
      description: description.value?.value?.text ?? null,
      writable: (access & 0x02) !== 0,
      historizing: (access & HISTORY_READ) !== 0
    }
  }

  /**
   * Valeur lue, structures décodées. Une structure que node-opcua ne sait pas décoder est reconstituée
   * à partir de ses variables membres (`members`), avec la raison de l'échec (`structureError`).
   */
  async decodedPlain(nodeId, dataValue) {
    await this.structures.promote([dataValue])
    const plain = dataValueToPlain(dataValue)
    if (!hasOpaque(dataValue.value)) return plain
    plain.structureError = await this.structures.diagnose(dataValue.value).catch((err) => err.message)
    const members = await this.structures.readMembers(nodeId).catch(() => undefined)
    if (members) Object.assign(plain, { value: members, members: true })
    return plain
  }

  async write(nodeId, rawValue) {
    const session = this.requireSession()
    const [dataType, valueRank] = await session.read([
      { nodeId, attributeId: AttributeIds.DataType },
      { nodeId, attributeId: AttributeIds.ValueRank }
    ])
    const info = await this.typeInfo(dataType.value.value, valueRank.value?.value ?? -1)
    let variant
    try {
      variant = await this.toVariant(info, rawValue)
    } catch (err) {
      // Structure que node-opcua ne sait pas encoder : écrite membre par membre, si le serveur les expose.
      if (info.builtIn !== 'ExtensionObject' || info.array) throw err
      const fields = parseJson(rawValue)
      if (!fields || typeof fields !== 'object' || !(await this.structures.members(nodeId)).length) throw err
      await this.writeMembers(nodeId, fields)
      return { statusCode: 'Good', value: fields, members: true }
    }
    const statusCode = await session.write({ nodeId, attributeId: AttributeIds.Value, value: { value: variant } })
    if (!statusCode.isGood()) throw new Error(t('opcua.errors.writeRefused', { status: statusCode.name }))
    return { statusCode: statusCode.name, value: toPlain(variant.value) }
  }

  /**
   * Écrit les champs d'une structure dans ses variables membres (nom du membre, ou avec une majuscule
   * initiale) ; un membre lui-même structuré est écrit de la même façon s'il le faut (voir write).
   * Écriture non atomique.
   */
  async writeMembers(nodeId, fields) {
    const members = await this.structures.members(nodeId)
    for (const [key, value] of Object.entries(fields)) {
      const upper = key.charAt(0).toUpperCase() + key.slice(1)
      const member = members.find((m) => m.name === key) ?? members.find((m) => m.name === upper)
      if (!member) throw new Error(t('opcua.errors.unknownMember', { name: key }))
      await this.write(member.nodeId, value)
    }
  }

  /** Valeurs historisées d'une variable entre `start` et `end` (ISO ou ms). */
  async history(nodeId, start, end = Date.now()) {
    const result = await this.requireSession().readHistoryValue(nodeId, new Date(start), new Date(end), {
      returnBounds: false
    })
    if (!result.statusCode.isGood())
      throw new Error(t('opcua.errors.historyRefused', { status: result.statusCode.name }))
    const values = result.historyData?.dataValues ?? []
    await this.structures.promote(values)
    return values.map(dataValueToPlain)
  }

  // --- Méthodes ------------------------------------------------------------------

  /** Objet parent et arguments d'une méthode. */
  async methodInfo(methodId) {
    const session = this.requireSession()
    const parents = await session.browse({
      nodeId: methodId,
      browseDirection: BrowseDirection.Inverse,
      referenceTypeId: 'HasComponent',
      includeSubtypes: true,
      nodeClassMask: 0,
      resultMask: 63
    })
    const objectId = parents.references?.[0]?.nodeId.toString()
    if (!objectId) throw new Error(t('opcua.errors.noMethodParent'))
    const { inputArguments = [], outputArguments = [] } = await session.getArgumentDefinition(resolveNodeId(methodId))
    const describe = (args) =>
      Promise.all(
        args.map(async (a) => ({
          name: a.name,
          description: a.description?.text ?? null,
          ...(await this.typeInfo(a.dataType, a.valueRank)),
          dataTypeId: a.dataType.toString()
        }))
      )
    return { objectId, methodId, inputs: await describe(inputArguments), outputs: await describe(outputArguments) }
  }

  /** Appelle une méthode ; `inputs` : saisies de l'utilisateur, dans l'ordre des arguments. */
  async call(methodId, inputs = []) {
    const info = await this.methodInfo(methodId)
    const inputArguments = await Promise.all(info.inputs.map((arg, i) => this.toVariant(arg, inputs[i] ?? '')))
    const result = await this.requireSession().call({ objectId: info.objectId, methodId, inputArguments })
    await this.structures.promote((result.outputArguments ?? []).map((value) => ({ value })))
    return {
      statusCode: result.statusCode.name,
      outputs: (result.outputArguments ?? []).map((v, i) => ({
        name: info.outputs[i]?.name ?? `#${i}`,
        value: toPlain(v.value)
      }))
    }
  }

  // --- Événements et alarmes -------------------------------------------------------

  /** S'abonne aux événements de l'objet Server, puis demande l'état courant des alarmes. */
  async subscribeEvents() {
    const session = this.requireSession()
    if (this.eventItem) return this.status()
    const keys = Object.keys(EVENT_FIELDS)
    const item = ClientMonitoredItem.create(
      this.subscription,
      { nodeId: SERVER_OBJECT, attributeId: AttributeIds.EventNotifier },
      {
        samplingInterval: 0,
        discardOldest: true,
        queueSize: 1000,
        filter: constructEventFilter(Object.values(EVENT_FIELDS))
      },
      TimestampsToReturn.Both
    )
    item.on('changed', (fields) => {
      // Une alarme désactivée (ou supprimée) renvoie un code d'état à la place de ses champs.
      const disabled = fields.some((f) => f?.dataType === DataType.StatusCode)
      const raw = Object.fromEntries(
        keys.map((key, i) => [key, fields[i]?.dataType === DataType.StatusCode ? null : (fields[i]?.value ?? null)])
      )
      this.eventToPlain(raw, disabled).then(this.onEvent, () => {})
    })
    this.eventItem = item
    await new Promise((resolve) => (item.monitoredItemId ? resolve() : item.once('initialized', resolve)))
    await session
      .call({
        objectId: CONDITION_TYPE,
        methodId: CONDITION_REFRESH,
        inputArguments: [{ dataType: DataType.UInt32, value: this.subscription.subscriptionId }]
      })
      .catch(() => {})
    this.onStatus(this.status())
    return this.status()
  }

  async unsubscribeEvents() {
    const item = this.eventItem
    this.eventItem = null
    await item?.terminate().catch(() => {})
    this.onStatus(this.status())
    return this.status()
  }

  async eventToPlain(raw, disabled) {
    return {
      disabled,
      eventId: raw.eventId ? raw.eventId.toString('hex') : null,
      eventType: raw.eventType ? await this.typeName(raw.eventType).catch(() => raw.eventType.toString()) : null,
      sourceName: raw.sourceName,
      time: raw.time?.toISOString() ?? null,
      message: raw.message?.text ?? null,
      severity: raw.severity,
      conditionId: raw.conditionId?.toString() ?? null,
      conditionName: raw.conditionName,
      active: raw.active,
      acked: raw.acked,
      retain: raw.retain
    }
  }

  /** Acquitte une alarme (`eventId` : identifiant hexadécimal du dernier événement de l'alarme). */
  async acknowledge(conditionId, eventId, comment = '') {
    const statusCode = await this.requireSession().acknowledgeCondition(
      resolveNodeId(conditionId),
      Buffer.from(eventId, 'hex'),
      String(comment)
    )
    if (!statusCode.isGood()) throw new Error(t('opcua.errors.ackRefused', { status: statusCode.name }))
    return statusCode.name
  }

  /** Surveille une variable ; `label` : nom affiché (chemin dans l'arborescence). */
  async subscribe(nodeId, label) {
    this.requireSession()
    this.monitor(nodeId, label)
    this.onStatus(this.status())
    return this.status()
  }

  monitor(nodeId, label) {
    if (label) this.labels.set(nodeId, String(label))
    if (this.monitored.has(nodeId)) return false
    const item = ClientMonitoredItem.create(
      this.subscription,
      { nodeId, attributeId: AttributeIds.Value },
      { samplingInterval: 100, discardOldest: true, queueSize: 10 },
      TimestampsToReturn.Both
    )
    item.on('changed', (dv) => this.dataChanged(nodeId, dv))
    item.on('err', (message) => this.onDataChange({ nodeId, value: null, statusCode: String(message) }))
    this.monitored.set(nodeId, item)
    return true
  }

  /** Valeur reçue d'un nœud surveillé ; une structure non décodée l'est avant d'être transmise. */
  dataChanged(nodeId, dataValue) {
    const emit = (plain) => {
      if (!this.monitored.has(nodeId)) return
      const change = { nodeId, ...plain }
      this.recordChange(this.last.get(nodeId), change)
      this.last.set(nodeId, change)
      this.onDataChange(change)
    }
    if (!hasOpaque(dataValue.value)) return emit(dataValueToPlain(dataValue))
    // Décodage en cours : seule la dernière valeur reçue entre-temps sera décodée ensuite.
    const pending = this.decoding.get(nodeId)
    if (pending) return void (pending.next = dataValue)
    const entry = { next: dataValue }
    this.decoding.set(nodeId, entry)
    ;(async () => {
      while (entry.next && this.structures) {
        const current = entry.next
        entry.next = null
        emit(await this.decodedPlain(nodeId, current).catch(() => dataValueToPlain(current)))
      }
      this.decoding.delete(nodeId)
    })()
  }

  /**
   * Changement d'une variable surveillée pour le visualiseur : première valeur reçue (`initial`),
   * puis un changement par champ modifié (`value` ; structures : chemin du champ dans `field`) et par
   * changement de statut (`status`). Entrée : { id, time, nodeId, label, kind, field, old, new }.
   */
  recordChange(previous, current) {
    const base = { nodeId: current.nodeId, label: this.labels.get(current.nodeId) ?? current.nodeId }
    const time = current.sourceTimestamp ?? current.serverTimestamp ?? new Date().toISOString()
    const entries = []
    if (!previous) entries.push({ kind: 'initial', field: '', old: null, new: current.value })
    else {
      for (const c of changedFields(previous.value, current.value)) {
        entries.push({ kind: 'value', field: c.path, old: c.old ?? null, new: c.new ?? null })
      }
      if (previous.statusCode !== current.statusCode) {
        entries.push({ kind: 'status', field: '', old: previous.statusCode ?? null, new: current.statusCode ?? null })
      }
    }
    if (!entries.length) return
    for (const entry of entries) {
      const full = { id: ++this.changeSeq, time, ...base, ...entry }
      this.changes.push(full)
      this.pendingChanges.push(full)
    }
    if (this.changes.length > MAX_CHANGES) this.changes.splice(0, this.changes.length - MAX_CHANGES)
    this.changeTimer ??= setTimeout(() => this.flushChanges(), CHANGES_FLUSH)
  }

  changeSeq = 0

  flushChanges() {
    clearTimeout(this.changeTimer)
    this.changeTimer = null
    if (!this.pendingChanges.length) return
    const batch = this.pendingChanges
    this.pendingChanges = []
    this.onChanges(batch)
  }

  /** Changements conservés, du plus ancien au plus récent. */
  changeLog() {
    return this.changes
  }

  clearChanges() {
    this.changes = []
    this.pendingChanges = []
    return []
  }

  async unsubscribe(nodeId) {
    await this.unmonitor(nodeId)
    this.onStatus(this.status())
    return this.status()
  }

  async unmonitor(nodeId) {
    const item = this.monitored.get(nodeId)
    this.last.delete(nodeId)
    this.labels.delete(nodeId)
    if (item) {
      this.monitored.delete(nodeId)
      await item.terminate().catch(() => {})
    }
  }

  /** ConditionType et tous ses sous-types (alarmes…) : NodeId en texte. */
  async conditionTypeIds() {
    if (this.conditionTypes) return this.conditionTypes
    const session = this.requireSession()
    const ids = new Set([resolveNodeId(CONDITION_TYPE).toString()])
    let level = [CONDITION_TYPE]
    while (level.length) {
      const results = await browseComplete(
        session,
        level.map((nodeId) => ({
          nodeId,
          browseDirection: BrowseDirection.Forward,
          referenceTypeId: 'HasSubtype',
          includeSubtypes: true,
          nodeClassMask: NodeClass.ObjectType,
          resultMask: 63
        }))
      )
      level = []
      for (const ref of results.flatMap((r) => r.references ?? [])) {
        const id = ref.nodeId.toString()
        if (ids.has(id)) continue
        ids.add(id)
        level.push(id)
      }
    }
    this.conditionTypes = ids
    return ids
  }

  /**
   * Variables d'un dossier et de ses sous-dossiers (objets parcourus jusqu'à FOLDER_MAX_DEPTH niveaux,
   * hormis les alarmes),
   * avec leur chemin depuis ce dossier : [{ nodeId, path }] ; `truncated` : plus de `max` variables.
   */
  async folderVariables(nodeId, label = '', max = FOLDER_MAX_VARIABLES) {
    const session = this.requireSession()
    // Les alarmes sont des objets dont les variables (ActiveState, Quality…) ne sont pas des mesures.
    const conditions = await this.conditionTypeIds()
    const variables = []
    const seen = new Set([nodeId])
    let level = [{ nodeId, path: label }]
    for (let depth = 0; depth < FOLDER_MAX_DEPTH && level.length; depth++) {
      // Par lots : un serveur peut limiter le nombre de nœuds par requête Browse.
      const results = []
      for (let i = 0; i < level.length; i += BROWSE_BATCH) {
        const batch = level.slice(i, i + BROWSE_BATCH).map((folder) => ({
          nodeId: folder.nodeId,
          browseDirection: BrowseDirection.Forward,
          referenceTypeId: 'HierarchicalReferences',
          includeSubtypes: true,
          nodeClassMask: NodeClass.Object | NodeClass.Variable,
          resultMask: 63
        }))
        results.push(...(await browseComplete(session, batch)))
      }
      const next = []
      results.forEach((result, i) => {
        for (const ref of result.references ?? []) {
          const id = ref.nodeId.toString()
          if (seen.has(id) || ref.referenceTypeId.toString() === HAS_PROPERTY) continue
          seen.add(id)
          const name = ref.displayName.text ?? ref.browseName.name
          const path = level[i].path ? `${level[i].path}/${name}` : name
          if (ref.nodeClass === NodeClass.Variable) variables.push({ nodeId: id, path })
          else if (!conditions.has(ref.typeDefinition?.toString())) next.push({ nodeId: id, path })
        }
      })
      if (variables.length > max) return { variables: variables.slice(0, max), truncated: true }
      level = next
    }
    return { variables, truncated: false }
  }

  /** Surveille toutes les variables d'un dossier, sous-dossiers compris : { added, found, truncated }. */
  async subscribeFolder(nodeId, label = '') {
    const { variables, truncated } = await this.folderVariables(nodeId, label)
    let added = 0
    for (const v of variables) if (this.monitor(v.nodeId, v.path)) added++
    this.onStatus(this.status())
    return { added, found: variables.length, truncated }
  }

  /** Cesse de surveiller les variables d'un dossier et de ses sous-dossiers : { removed }. */
  async unsubscribeFolder(nodeId) {
    const { variables } = await this.folderVariables(nodeId, '', Infinity)
    let removed = 0
    for (const v of variables) {
      if (!this.monitored.has(v.nodeId)) continue
      await this.unmonitor(v.nodeId)
      removed++
    }
    this.onStatus(this.status())
    return { removed }
  }
}

/** Saisie JSON (texte) ou valeur déjà décodée. */
function parseJson(raw) {
  if (typeof raw !== 'string') return raw
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error(t('opcua.errors.invalidStruct', { value: raw }))
  }
}

/** Rend les erreurs de sécurité les plus courantes compréhensibles. */
function explain(err) {
  const msg = err?.message ?? String(err)
  if (/BadIdentityTokenRejected|BadUserAccessDenied|BadIdentityTokenInvalid/.test(msg)) {
    return t('opcua.errors.authRefused', { details: msg })
  }
  if (/BadSecurityChecksFailed|BadCertificateUntrusted|BadCertificate/.test(msg)) {
    return t('opcua.errors.certRefused', { details: msg })
  }
  if (/ANONYMOUS user token policy/i.test(msg)) {
    return t('opcua.errors.noAnonymous')
  }
  if (/USERNAME user token policy/i.test(msg)) {
    return t('opcua.errors.noUsername')
  }
  if (/End point must exist|cannot find endpoint|BadSecurityPolicyRejected|BadSecurityModeRejected/i.test(msg)) {
    return t('opcua.errors.noEndpoint')
  }
  return msg
}
