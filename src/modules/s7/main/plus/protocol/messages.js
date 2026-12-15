/**
 * Messages S7CommPlus : en-tête commun puis corps propre à chaque fonction. Chaque fonction a son
 * codage de requête et de réponse dans les deux sens (client et automate simulé).
 *
 *   requête  : 0x31, réservé (2), fonction (2), réservé (2), séquence (2), session (4), flags (1), corps
 *   réponse  : 0x32, réservé (2), fonction (2), réservé (2), séquence (2), flags (1), valeur de retour (VLQ 64), …
 *
 * Une fois la session établie, les requêtes portent un identifiant d'intégrité (VLQ) avant leur
 * remplissage final, et les réponses l'identifiant « séquence + intégrité » de la requête.
 */
import { FUNCTION, IDS, OPCODE, RETURN_ERROR_EXTENSION, TRANSPORT_FLAGS } from './ids.js'
import { ProtocolError, Reader, Writer, readValue, writeValue } from './codec.js'
import { readObject, readObjectList, readObjectQualifier, writeObject, writeObjectQualifier } from './objects.js'

// --- En-têtes ------------------------------------------------------------------------------

export function requestHeader({ fn, seq, sessionId, transportFlags = TRANSPORT_FLAGS.DEFAULT }) {
  return new Writer().u8(OPCODE.REQUEST).u16(0).u16(fn).u16(0).u16(seq).u32(sessionId).u8(transportFlags)
}

export function responseHeader({ fn, seq, transportFlags = 0x00, returnValue = 0n }) {
  return new Writer().u8(OPCODE.RESPONSE).u16(0).u16(fn).u16(0).u16(seq).u8(transportFlags).vlq64(returnValue)
}

/**
 * En-tête d'un message reçu : { opcode, fn, seq, sessionId?, transportFlags, returnValue?, reader }.
 * `reader` est positionné sur le corps.
 */
export function readHeader(data) {
  const r = new Reader(data)
  const opcode = r.u8()
  r.u16()
  const fn = r.u16()
  r.u16()
  const seq = r.u16()
  if (opcode === OPCODE.REQUEST) {
    const sessionId = r.u32()
    return { opcode, fn, seq, sessionId, transportFlags: r.u8(), reader: r }
  }
  if (opcode === OPCODE.RESPONSE || opcode === OPCODE.RESPONSE2) {
    const transportFlags = r.u8()
    return { opcode, fn, seq, transportFlags, returnValue: r.vlq64(), reader: r }
  }
  if (opcode === OPCODE.NOTIFICATION) return { opcode, fn, seq, reader: r }
  throw new ProtocolError(`Code d'opération inconnu : 0x${opcode.toString(16)}`)
}

/** La valeur de retour signale une erreur (un objet d'erreur suit si le bit d'extension est mis). */
export const hasErrorObject = (returnValue) => (BigInt(returnValue) & RETURN_ERROR_EXTENSION) !== 0n

/** Code d'erreur d'une valeur de retour : ses 16 bits de poids faible, signés (négatif = erreur). */
export const returnCode = (returnValue) => Number(BigInt.asIntN(16, BigInt(returnValue)))

const end = (w, iid) => {
  if (iid !== undefined && iid !== null) w.vlq(iid)
  return w.u32(0)
}

/** Identifiant d'intégrité d'une requête reçue : présent s'il reste plus que le remplissage final. */
const readIntegrity = (r, fill = 4) => (r.remaining > fill ? r.vlq() : undefined)

// --- Adresses de variables -------------------------------------------------------------------

/**
 * Adresse d'une variable : { symbolCrc, area, subArea, lids }. `area` : 0x8A0E0000 + n° de DB ou
 * zone I / Q / M ; `subArea` : DB.ValueActual ou ControllerArea.ValueActual ; `lids` : chemin des
 * identifiants de la variable (membre de structure, indice de tableau…).
 */
export const addressFields = (address) => 4 + address.lids.length

export function writeAddress(w, a) {
  w.vlq(a.symbolCrc ?? 0)
    .vlq(a.area)
    .vlq(a.lids.length + 1)
    .vlq(a.subArea)
  for (const lid of a.lids) w.vlq(lid)
  return w
}

export function readAddress(r) {
  const symbolCrc = r.vlq()
  const area = r.vlq()
  const count = r.vlq()
  if (count < 1 || count > 64) throw new ProtocolError('Adresse de variable invalide')
  const subArea = r.vlq()
  const lids = []
  for (let i = 1; i < count; i++) lids.push(r.vlq())
  return { symbolCrc, area, subArea, lids }
}

// --- InitSsl -------------------------------------------------------------------------------

export const initSslRequest = ({ seq }) =>
  end(requestHeader({ fn: FUNCTION.INIT_SSL, seq, sessionId: 0, transportFlags: TRANSPORT_FLAGS.INIT_SSL }))

export const initSslResponse = ({ seq, returnValue = 0n }) =>
  responseHeader({ fn: FUNCTION.INIT_SSL, seq, returnValue }).u32(0)

// --- CreateObject (session) ----------------------------------------------------------------

/** Requête de création d'une session : objet ServerSession dans le conteneur des sessions. */
export function createSessionRequest({ seq }) {
  const w = requestHeader({
    fn: FUNCTION.CREATE_OBJECT,
    seq,
    sessionId: IDS.ObjectNullServerSession,
    transportFlags: TRANSPORT_FLAGS.CREATE_OBJECT
  })
  w.u32(IDS.ObjectServerSessionContainer)
  writeValue(w, { type: 'UDInt', value: 0 })
  w.u32(0)
  writeObject(w, {
    rid: IDS.GetNewRIDOnServer,
    classId: IDS.ClassServerSession,
    attributes: new Map([[IDS.ServerSessionClientRID, { type: 'RID', value: 0x80c3c901 }]]),
    objects: [{ rid: IDS.GetNewRIDOnServer, classId: IDS.ClassSubscriptions, attributes: new Map(), objects: [] }]
  })
  return w.u32(0)
}

export function readCreateObjectRequest(r) {
  const requestId = r.u32()
  const value = readValue(r)
  r.u32()
  // Identifiant d'intégrité facultatif avant l'objet.
  const iid = r.peek() === 0xa1 ? undefined : r.vlq()
  return { requestId, value, iid, object: readObject(r) }
}

export function createObjectResponse({ seq, returnValue = 0n, ids, object }) {
  const w = responseHeader({ fn: FUNCTION.CREATE_OBJECT, seq, returnValue }).u8(ids.length)
  for (const id of ids) w.vlq(id)
  return writeObject(w, object)
}

export function readCreateObjectResponse(r) {
  const ids = []
  for (let n = r.u8(); n > 0; n--) ids.push(r.vlq())
  return { ids, object: r.remaining ? readObject(r) : null }
}

// --- DeleteObject --------------------------------------------------------------------------

export function deleteObjectRequest({ seq, sessionId, objectId, iid }) {
  const w = requestHeader({ fn: FUNCTION.DELETE_OBJECT, seq, sessionId }).u32(objectId).u8(0)
  return end(writeObjectQualifier(w), iid)
}

export function readDeleteObjectRequest(r) {
  const objectId = r.u32()
  r.u8()
  readObjectQualifier(r)
  return { objectId, iid: readIntegrity(r) }
}

export const deleteObjectResponse = ({ seq, returnValue = 0n, objectId, iid }) => {
  const w = responseHeader({ fn: FUNCTION.DELETE_OBJECT, seq, returnValue }).u32(objectId)
  return iid === undefined ? w : w.vlq(iid)
}

// --- Explore -------------------------------------------------------------------------------

/**
 * Exploration d'un objet : ses enfants (récursivement) avec les attributs demandés. `filter` :
 * valeur Struct (filtre « instance de » une classe…).
 */
export function exploreRequest({ seq, sessionId, exploreId, recursive = true, attributes = [], filter, iid }) {
  const w = requestHeader({ fn: FUNCTION.EXPLORE, seq, sessionId })
    .u32(exploreId)
    .vlq(0)
    .u8(recursive ? 1 : 0)
    .u8(1)
    .u8(0)
  if (filter) writeValue(w.u8(1), filter)
  w.u8(0).vlq(attributes.length)
  for (const id of attributes) w.vlq(id)
  // Un octet de remplissage de plus que les autres fonctions (exigé par PLCSim).
  return end(w, iid).u8(0)
}

export function readExploreRequest(r) {
  const exploreId = r.u32()
  r.vlq()
  const recursive = r.u8() === 1
  r.u8()
  r.u8()
  let filter = null
  if (r.u8() === 1) {
    filter = readValue(r)
    r.u8()
  }
  const attributes = []
  for (let n = r.vlq(); n > 0; n--) attributes.push(r.vlq())
  return { exploreId, recursive, filter, attributes, iid: readIntegrity(r, 5) }
}

export function exploreResponse({ seq, returnValue = 0n, exploreId, iid, objects }) {
  const w = responseHeader({ fn: FUNCTION.EXPLORE, seq, returnValue }).u32(exploreId)
  if (iid !== undefined) w.vlq(iid)
  for (const obj of objects) writeObject(w, obj)
  return w
}

export function readExploreResponse(r, { withIntegrity = true } = {}) {
  const exploreId = r.u32()
  const iid = withIntegrity ? r.vlq() : undefined
  return { exploreId, iid, objects: readObjectList(r) }
}

// --- GetMultiVariables ---------------------------------------------------------------------

export function getMultiVariablesRequest({ seq, sessionId, addresses, iid }) {
  const w = requestHeader({ fn: FUNCTION.GET_MULTI_VARIABLES, seq, sessionId })
    .u32(0)
    .vlq(addresses.length)
    .vlq(addresses.reduce((n, a) => n + addressFields(a), 0))
  for (const a of addresses) writeAddress(w, a)
  return end(writeObjectQualifier(w), iid)
}

export function readGetMultiVariablesRequest(r) {
  r.u32()
  const count = r.vlq()
  r.vlq()
  const addresses = Array.from({ length: count }, () => readAddress(r))
  readObjectQualifier(r)
  return { addresses, iid: readIntegrity(r) }
}

/** `results` : [{ value: PValue } | { error: BigInt }] dans l'ordre des adresses (numéros à partir de 1). */
export function getMultiVariablesResponse({ seq, results, iid }) {
  const failed = results.some((x) => x.error !== undefined)
  const w = responseHeader({ fn: FUNCTION.GET_MULTI_VARIABLES, seq, returnValue: failed ? 1n : 0n })
  results.forEach((x, i) => x.value && writeValue(w.vlq(i + 1), x.value))
  w.vlq(0)
  results.forEach((x, i) => x.error !== undefined && w.vlq(i + 1).vlq64(x.error))
  return w.vlq(0).vlq(iid ?? 0)
}

export function readGetMultiVariablesResponse(r, count) {
  const results = Array.from({ length: count }, () => ({ error: 0xffffffffffffffffn }))
  for (let item = r.vlq(); item > 0; item = r.vlq()) {
    const value = readValue(r)
    if (results[item - 1]) results[item - 1] = { value }
  }
  for (let item = r.vlq(); item > 0; item = r.vlq()) {
    const error = r.vlq64()
    if (results[item - 1]) results[item - 1] = { error }
  }
  return { results, iid: r.remaining ? r.vlq() : undefined }
}

// --- SetMultiVariables ---------------------------------------------------------------------

/**
 * Écriture de variables (`addresses` : adresses de variables) ou d'attributs d'un objet
 * (`inObjectId` et `attributeIds`). `values` : PValue dans le même ordre.
 */
export function setMultiVariablesRequest({
  seq,
  sessionId,
  inObjectId = 0,
  addresses = [],
  attributeIds = [],
  values,
  iid
}) {
  const w = requestHeader({ fn: FUNCTION.SET_MULTI_VARIABLES, seq, sessionId }).u32(inObjectId).vlq(values.length)
  if (inObjectId) {
    w.vlq(attributeIds.length)
    for (const id of attributeIds) w.vlq(id)
  } else {
    w.vlq(addresses.reduce((n, a) => n + addressFields(a), 0))
    for (const a of addresses) writeAddress(w, a)
  }
  values.forEach((v, i) => writeValue(w.vlq(i + 1), v))
  w.u8(0)
  return end(writeObjectQualifier(w), iid)
}

export function readSetMultiVariablesRequest(r) {
  const inObjectId = r.u32()
  const count = r.vlq()
  let addresses = []
  let attributeIds = []
  if (inObjectId) {
    for (let n = r.vlq(); n > 0; n--) attributeIds.push(r.vlq())
  } else {
    r.vlq()
    addresses = Array.from({ length: count }, () => readAddress(r))
  }
  const values = new Array(count).fill(null)
  for (let item = r.vlq(); item > 0; item = r.vlq()) {
    const value = readValue(r)
    if (item <= count) values[item - 1] = value
  }
  readObjectQualifier(r)
  return { inObjectId, addresses, attributeIds, values, iid: readIntegrity(r) }
}

/** `errors` : [{ item, error: BigInt }] (numéros à partir de 1) pour les éléments refusés. */
export function setMultiVariablesResponse({ seq, errors = [], iid }) {
  const w = responseHeader({ fn: FUNCTION.SET_MULTI_VARIABLES, seq, returnValue: errors.length ? 1n : 0n })
  for (const { item, error } of errors) w.vlq(item).vlq64(error)
  w.vlq(0)
  return iid === undefined ? w : w.vlq(iid)
}

export function readSetMultiVariablesResponse(r) {
  const errors = []
  for (let item = r.vlq(); item > 0; item = r.vlq()) errors.push({ item, error: r.vlq64() })
  return { errors, iid: r.remaining ? r.vlq() : undefined }
}

// --- SetVariable / GetVarSubStreamed (attribut d'un objet) ---------------------------------

export function setVariableRequest({ seq, sessionId, inObjectId, attributeId, value, iid }) {
  const w = requestHeader({ fn: FUNCTION.SET_VARIABLE, seq, sessionId }).u32(inObjectId).vlq(1).vlq(attributeId)
  writeValue(w, value)
  writeObjectQualifier(w).u8(0)
  return end(w, iid)
}

export function readSetVariableRequest(r) {
  const inObjectId = r.u32()
  r.vlq()
  const attributeId = r.vlq()
  const value = readValue(r)
  readObjectQualifier(r)
  r.u8()
  return { inObjectId, attributeId, value, iid: readIntegrity(r) }
}

export const setVariableResponse = ({ seq, returnValue = 0n, iid }) =>
  responseHeader({ fn: FUNCTION.SET_VARIABLE, seq, returnValue }).vlq(iid ?? 0)

export function getVarSubstreamedRequest({ seq, sessionId, inObjectId, attributeId, iid }) {
  const w = requestHeader({ fn: FUNCTION.GET_VAR_SUBSTREAMED, seq, sessionId }).u32(inObjectId)
  writeValue(w, { type: 'UDInt', addressArray: true, value: [attributeId] })
  writeObjectQualifier(w).u16(0x0001)
  return end(w, iid)
}

export function readGetVarSubstreamedRequest(r) {
  const inObjectId = r.u32()
  const address = readValue(r)
  readObjectQualifier(r)
  r.u16()
  return { inObjectId, attributeId: address.value?.[0] ?? address.value, iid: readIntegrity(r) }
}

export function getVarSubstreamedResponse({ seq, returnValue = 0n, value, iid }) {
  const w = responseHeader({ fn: FUNCTION.GET_VAR_SUBSTREAMED, seq, returnValue }).u8(0)
  writeValue(w, value ?? { type: 'Null' })
  return w.vlq(iid ?? 0)
}

export function readGetVarSubstreamedResponse(r) {
  r.u8()
  const value = readValue(r)
  return { value, iid: r.remaining ? r.vlq() : undefined }
}

/** Corps d'une réponse d'erreur générique (fonction inconnue) : valeur de retour seule. */
export const errorResponse = ({ fn, seq, returnValue }) => responseHeader({ fn, seq, returnValue })
