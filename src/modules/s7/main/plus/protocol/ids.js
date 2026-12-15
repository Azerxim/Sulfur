/**
 * Constantes du protocole S7CommPlus (S7-1200 / S7-1500).
 *
 * Le protocole n'est pas documenté par Siemens : les valeurs viennent de l'analyse publique du
 * protocole (dissecteur Wireshark « s7comm_plus » et pilote S7CommPlusDriver de Thomas Wiens).
 */

/** Versions de protocole (deuxième octet de l'en-tête 0x72). */
export const PROTOCOL = { V1: 0x01, V2: 0x02, V3: 0x03, SYSTEM_EVENT: 0xfe }

export const OPCODE = { REQUEST: 0x31, RESPONSE: 0x32, NOTIFICATION: 0x33, RESPONSE2: 0x02 }

export const FUNCTION = {
  ERROR: 0x04b1,
  EXPLORE: 0x04bb,
  CREATE_OBJECT: 0x04ca,
  DELETE_OBJECT: 0x04d4,
  SET_VARIABLE: 0x04f2,
  GET_VARIABLE: 0x04fc,
  SET_MULTI_VARIABLES: 0x0542,
  GET_MULTI_VARIABLES: 0x054c,
  INVOKE: 0x056b,
  SET_VAR_SUBSTREAMED: 0x057c,
  GET_VAR_SUBSTREAMED: 0x0586,
  INIT_SSL: 0x05b3
}

/** Fonctions dont l'identifiant d'intégrité suit le compteur des écritures (l'autre compteur sinon). */
export const SET_FUNCTIONS = new Set([
  FUNCTION.SET_MULTI_VARIABLES,
  FUNCTION.SET_VARIABLE,
  FUNCTION.SET_VAR_SUBSTREAMED,
  FUNCTION.DELETE_OBJECT,
  FUNCTION.CREATE_OBJECT
])

/** Octet « transport flags » des requêtes. */
export const TRANSPORT_FLAGS = { INIT_SSL: 0x30, DEFAULT: 0x34, CREATE_OBJECT: 0x36 }

/** Types des valeurs (PValue). */
export const DATATYPE = {
  Null: 0x00,
  Bool: 0x01,
  USInt: 0x02,
  UInt: 0x03,
  UDInt: 0x04,
  ULInt: 0x05,
  SInt: 0x06,
  Int: 0x07,
  DInt: 0x08,
  LInt: 0x09,
  Byte: 0x0a,
  Word: 0x0b,
  DWord: 0x0c,
  LWord: 0x0d,
  Real: 0x0e,
  LReal: 0x0f,
  Timestamp: 0x10,
  Timespan: 0x11,
  RID: 0x12,
  AID: 0x13,
  Blob: 0x14,
  WString: 0x15,
  Variant: 0x16,
  Struct: 0x17,
  S7String: 0x19
}

export const DATATYPE_NAME = Object.fromEntries(Object.entries(DATATYPE).map(([name, code]) => [code, name]))

/** Drapeaux du type d'une valeur : tableau, tableau d'adresses, tableau creux. */
export const VALUE_FLAGS = { ARRAY: 0x10, ADDRESS_ARRAY: 0x20, SPARSE_ARRAY: 0x40 }

/** Balises des éléments d'un objet. */
export const ELEMENT = {
  START_OF_OBJECT: 0xa1,
  TERMINATING_OBJECT: 0xa2,
  ATTRIBUTE: 0xa3,
  RELATION: 0xa4,
  START_OF_TAG_DESCRIPTION: 0xa7,
  TERMINATING_TAG_DESCRIPTION: 0xa8,
  VARTYPE_LIST: 0xab,
  VARNAME_LIST: 0xac
}

/** Identifiants d'objets, de classes et d'attributs. */
export const IDS = {
  None: 0,
  ThePLCProgram: 3,
  TheCPUexecUnit: 52,
  TheIArea: 80,
  TheQArea: 81,
  TheMArea: 82,
  TheS7Counters: 83,
  TheS7Timers: 84,
  ObjectRoot: 201,
  GetNewRIDOnServer: 211,
  ObjectVariableTypeName: 233,
  ClassSubscriptions: 255,
  ObjectServerSessionContainer: 285,
  ClassServerSession: 287,
  ObjectNullServerSession: 288,
  ServerSessionClientRID: 300,
  ServerSessionRequest: 303,
  ServerSessionResponse: 304,
  ServerSessionVersion: 306,
  SessionVersionSystemPAOMString: 319,
  ClassTypeInfo: 511,
  ClassOMSTypeInfoContainer: 534,
  ObjectOMSTypeInfoContainer: 537,
  Legitimate: 1846,
  Filter: 1246,
  FilterOperation: 1247,
  AddressCount: 1249,
  Address: 1250,
  FilterValue: 1251,
  ObjectQualifier: 1256,
  ParentRID: 1257,
  CompositionAID: 1258,
  KeyQualifier: 1259,
  EffectiveProtectionLevel: 1842,
  ActiveProtectionLevel: 1843,
  CPUexecUnitOperatingStateReq: 2167,
  PLCProgramClass: 2520,
  BlockNumber: 2521,
  DBValueInitial: 2548,
  DBValueActual: 2550,
  DBClass: 2574,
  ControllerAreaValueInitial: 3735,
  ControllerAreaValueActual: 3736,
  ASObjectESComment: 4288,
  LegitimationPayloadStruct: 40400,
  LegitimationPayloadType: 40401,
  LegitimationPayloadUsername: 40402,
  LegitimationPayloadPassword: 40403
}

/** Zone d'accès d'un bloc de données : 0x8A0E0000 + numéro du DB. */
export const DB_AREA_BASE = 0x8a0e0000
export const dbArea = (number) => (DB_AREA_BASE + (number & 0xffff)) >>> 0
export const isDbArea = (area) => area >>> 16 === DB_AREA_BASE >>> 16

/** Zones d'entrées, sorties et mémentos : objet et informations de type de leurs variables API. */
export const CONTROLLER_AREAS = {
  I: { rid: IDS.TheIArea, typeInfo: 0x90010000 },
  Q: { rid: IDS.TheQArea, typeInfo: 0x90020000 },
  M: { rid: IDS.TheMArea, typeInfo: 0x90030000 }
}
export const CONTROLLER_AREA_BY_RID = Object.fromEntries(Object.entries(CONTROLLER_AREAS).map(([k, a]) => [a.rid, k]))

/** Identifiant de variable (LID) qui renvoie, dans un DB, la référence de ses informations de type. */
export const LID_TYPE_INFO = 1

/** Niveaux de protection de la CPU (attribut EffectiveProtectionLevel). */
export const ACCESS_LEVEL = { FULL: 1, READ: 2, HMI: 3, NONE: 4 }

/** Type de la charge utile d'authentification (nouvelle méthode, firmware récent). */
export const LEGITIMATION_TYPE = { LEGACY: 1, NEW: 2 }

/** État de fonctionnement demandé (CPUexecUnit.operatingStateReq). */
export const OPERATING_STATE = { STOP: 1, RUN: 3 }

/** Étiquette TLS de la clé dérivée pour l'authentification (« OMS exporter secret »). */
export const OMS_EXPORTER_LABEL = 'EXPERIMENTAL_OMS'

/** Bit « extension d'erreur » d'une valeur de retour : un objet d'erreur suit. */
export const RETURN_ERROR_EXTENSION = 0x4000000000000000n

/**
 * Types logiciels des variables de l'automate (« softdatatype » des informations de type).
 */
export const SOFT_DATATYPE = {
  Void: 0,
  Bool: 1,
  Byte: 2,
  Char: 3,
  Word: 4,
  Int: 5,
  DWord: 6,
  DInt: 7,
  Real: 8,
  Date: 9,
  TimeOfDay: 10,
  Time: 11,
  S5Time: 12,
  DateAndTime: 14,
  Array: 16,
  Struct: 17,
  String: 19,
  BBool: 40,
  LReal: 48,
  ULInt: 49,
  LInt: 50,
  LWord: 51,
  USInt: 52,
  UInt: 53,
  UDInt: 54,
  SInt: 55,
  WChar: 61,
  WString: 62,
  LTime: 64,
  LTOD: 65,
  LDT: 66,
  DTL: 67
}

/** Types d'informations de décalage d'une variable (bits 12 à 15 des attributs). */
export const OFFSET_INFO = {
  FB_ARRAY: 0,
  STRUCT_ELEM_STD: 1,
  STRUCT_ELEM_STRING: 2,
  STRUCT_ELEM_ARRAY_1DIM: 3,
  STRUCT_ELEM_ARRAY_MDIM: 4,
  STRUCT_ELEM_STRUCT: 5,
  STRUCT_ELEM_STRUCT_1DIM: 6,
  STRUCT_ELEM_STRUCT_MDIM: 7,
  STD: 8,
  STRING: 9,
  ARRAY_1DIM: 10,
  ARRAY_MDIM: 11,
  STRUCT: 12,
  STRUCT_1DIM: 13,
  STRUCT_MDIM: 14,
  FB_SFB: 15
}

/** Attributs d'une variable dans les informations de type. */
export const TAG_ATTRIBUTE = {
  OFFSET_INFO_TYPE: 0xf000,
  HMI_VISIBLE: 0x0800,
  HMI_READONLY: 0x0400,
  HMI_ACCESSIBLE: 0x0200,
  OPTIMIZED_ACCESS: 0x0080,
  BIT_OFFSET: 0x0007
}
