/** Valeurs partagées par l'interface et le process principal du module Siemens S7 Enhanced. */

/** Zones de l'automate simulé : blocs de données (`DB<n>`) et variables API des entrées, sorties, mémentos. */
export const CONTROLLER_AREA_KEYS = ['I', 'Q', 'M']

/** Niveaux de protection de la CPU (1 : accès complet … 4 : aucun accès). */
export const PROTECTION_LEVELS = { full: 1, read: 2, hmi: 3, none: 4 }
export const PROTECTION_BY_LEVEL = Object.fromEntries(Object.entries(PROTECTION_LEVELS).map(([k, v]) => [v, k]))

/** Connexion IHM ou ingénierie (TSAP distant « SIMATIC-ROOT-HMI » / « SIMATIC-ROOT-ES »). */
export const CONNECTION_KINDS = ['HMI', 'ES']

export const CPU_STATES = ['run', 'stop']

/** Générateurs de valeurs (libellés : simulations.* du SDK). */
export const SIMULATIONS = ['none', 'sine', 'ramp', 'random', 'toggle']

/**
 * Codes d'erreur des éléments renvoyés par l'automate simulé (libellés : s7.plus.itemErrors.*).
 * Les CPU réelles renvoient leurs propres codes, affichés en hexadécimal.
 */
export const ITEM_ERRORS = {
  NOT_FOUND: 0x53554c01,
  ACCESS_DENIED: 0x53554c02,
  READ_ONLY: 0x53554c03,
  TYPE_MISMATCH: 0x53554c04,
  OUT_OF_RANGE: 0x53554c05,
  NOT_SUPPORTED: 0x53554c06,
  HARDWARE_FAULT: 0x53554c07
}

/** Identité de la CPU simulée : référence et firmware (chaîne « 1;<référence>;V<version> » de la session). */
export const DEFAULT_IDENTITY = {
  orderCode: '6ES7 516-3AN02-0AB0',
  firmware: 'V3.1',
  name: 'PLC_1'
}

/** Références proposées : S7-1500 (firmware ≥ V2.9) et S7-1200 (≥ V4.5), seules à chiffrer les échanges. */
export const IDENTITY_PRESETS = [
  { label: 'CPU 1516-3 PN/DP (V3.1)', orderCode: '6ES7 516-3AN02-0AB0', firmware: 'V3.1' },
  { label: 'CPU 1511-1 PN (V2.9)', orderCode: '6ES7 511-1AK02-0AB0', firmware: 'V2.9' },
  { label: 'CPU 1214C DC/DC/DC (V4.7)', orderCode: '6ES7 214-1AG40-0XB0', firmware: 'V4.7' },
  { label: 'CPU 1214C DC/DC/DC (V4.5)', orderCode: '6ES7 214-1AG40-0XB0', firmware: 'V4.5' }
]

export const DEFAULT_SERVER_CONFIG = {
  host: '0.0.0.0',
  // 102 est le port standard (droits administrateur requis sous Linux, souvent pris sous Windows
  // par les services Siemens).
  port: 1102,
  updateRate: 100,
  /** Refuse toute écriture des clients (protection en écriture). */
  readOnly: false,
  identity: DEFAULT_IDENTITY,
  /** Niveau de protection sans mot de passe, et mot de passe qui donne l'accès complet. */
  protection: { level: 'full', password: '' },
  blocks: [
    { number: 1, name: 'Process' },
    { number: 2, name: 'Settings' }
  ],
  /**
   * Variables : `block` (`DB<n>`, `I`, `Q` ou `M`), `name` (membres de structure séparés par des
   * points), type, nombre d'éléments d'un tableau (`count`, 0 : variable simple), longueur d'une chaîne.
   */
  variables: [
    {
      id: 's7e-var-1',
      block: 'DB1',
      name: 'Temperature',
      dataType: 'Real',
      initialValue: 20,
      simulation: 'sine',
      period: 10000,
      min: 15,
      max: 25
    },
    {
      id: 's7e-var-2',
      block: 'DB1',
      name: 'Counter',
      dataType: 'DInt',
      initialValue: 0,
      simulation: 'ramp',
      period: 10000,
      min: 0,
      max: 1000
    },
    {
      id: 's7e-var-3',
      block: 'DB1',
      name: 'Motor.Running',
      dataType: 'Bool',
      initialValue: true,
      simulation: 'toggle',
      period: 5000,
      min: 0,
      max: 1
    },
    {
      id: 's7e-var-4',
      block: 'DB1',
      name: 'Motor.Speed',
      dataType: 'LReal',
      initialValue: 1450,
      simulation: 'random',
      period: 1000,
      min: 1400,
      max: 1500
    },
    {
      id: 's7e-var-5',
      block: 'DB1',
      name: 'Levels',
      dataType: 'Int',
      count: 8,
      initialValue: '10, 20, 30, 40, 50, 60, 70, 80',
      simulation: 'none',
      period: 1000,
      min: 0,
      max: 100
    },
    {
      id: 's7e-var-6',
      block: 'DB2',
      name: 'Setpoint',
      dataType: 'Real',
      initialValue: 50,
      simulation: 'none',
      period: 1000,
      min: 0,
      max: 100
    },
    {
      id: 's7e-var-7',
      block: 'DB2',
      name: 'Recipe',
      dataType: 'WString',
      length: 64,
      initialValue: 'Default',
      simulation: 'none',
      period: 1000,
      min: 0,
      max: 0
    },
    {
      id: 's7e-var-8',
      block: 'I',
      name: 'Start_Button',
      dataType: 'Bool',
      initialValue: false,
      simulation: 'none',
      period: 1000,
      min: 0,
      max: 1
    },
    {
      id: 's7e-var-9',
      block: 'M',
      name: 'Cycle_Count',
      dataType: 'UDInt',
      initialValue: 0,
      simulation: 'ramp',
      period: 60000,
      min: 0,
      max: 100000
    }
  ]
}

export const DEFAULT_CLIENT_CONFIG = {
  host: '127.0.0.1',
  port: 1102,
  /** TSAP distant : connexion IHM ou ingénierie. */
  connection: 'HMI',
  /** Empreinte SHA-256 attendue du certificat de la CPU (vide : certificat accepté et affiché). */
  thumbprint: '',
  username: '',
  /** Mot de passe de la CPU : jamais enregistré dans la configuration. */
  password: '',
  timeout: 5000,
  pollInterval: 500
}

/** Requête préparée du client. */
export const DEFAULT_CLIENT_REQUEST = { symbol: '"Process".Temperature' }
