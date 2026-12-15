import { builtinManifest } from '@modules/builtin'
export const CA_MODULE = builtinManifest({
  id: 'ca',
  name: 'Autorité de certification',
  description: 'Autorités de certification, émission et révocation de certificats X.509'
})

/** Algorithmes de clé (libellés : ca.keyAlgorithms.*). */
/**
 * Algorithmes de clé proposés, du plus recommandé au moins recommandé :
 *  - cnsa2 : cible post-quantique (CNSA 2.0, signatures ML-DSA-87) ;
 *  - cnsa1 : algorithmes classiques admis pendant la transition (CNSA 1.0 : P-384, RSA ≥ 3072,
 *    signatures en SHA-384) ;
 *  - legacy : à recenser et remplacer (P-256, RSA 2048), gardés pour les équipements qui
 *    n'acceptent rien d'autre.
 */
export const KEY_ALGORITHM_STATUS = {
  'ml-dsa-87': 'cnsa2',
  'ecdsa-p384': 'cnsa1',
  'rsa-3072': 'cnsa1',
  'rsa-4096': 'cnsa1',
  'ecdsa-p256': 'legacy',
  'rsa-2048': 'legacy'
}
export const KEY_ALGORITHMS = Object.keys(KEY_ALGORITHM_STATUS)
/** Groupes du menu de choix, dans l'ordre (libellés : ca.keyGroups.*). */
export const KEY_STATUSES = ['cnsa2', 'cnsa1', 'legacy']

/**
 * Profils de certificat (libellés : ca.profiles.*) :
 *  - server / client / serverClient : TLS (HTTPS, MQTT, Syslog…), usage étendu serverAuth / clientAuth ;
 *  - opcua : certificat d'instance d'application OPC UA (URI d'application dans les noms alternatifs) ;
 *  - modbus : Modbus/TCP Security, avec le rôle du client dans l'extension 1.3.6.1.4.1.50316.802.1.
 */
export const PROFILES = ['server', 'client', 'serverClient', 'opcua', 'modbus']

/** OID de l'extension « rôle » des certificats Modbus/TCP Security. */
export const MODBUS_ROLE_OID = '1.3.6.1.4.1.50316.802.1'

/** Motifs de révocation (RFC 5280, libellés : ca.reasons.*). */
export const REVOCATION_REASONS = {
  unspecified: 0,
  keyCompromise: 1,
  cACompromise: 2,
  affiliationChanged: 3,
  superseded: 4,
  cessationOfOperation: 5
}

/** Formats d'export (libellés : ca.formats.*). */
export const EXPORT_FORMATS = ['cert-pem', 'cert-der', 'chain-pem', 'key-pem', 'p12']

/** Durée de validité maximale, en jours (100 ans). */
export const MAX_VALIDITY_DAYS = 36500

/** Validité d'une liste de révocation (CRL) générée, en jours. */
export const CRL_VALIDITY_DAYS = 30

export const DEFAULT_AUTHORITY = {
  commonName: 'Sulfur Test Root CA',
  organization: 'Sulfur',
  organizationalUnit: '',
  country: '',
  state: '',
  locality: '',
  email: '',
  validityDays: 3650,
  keyAlgorithm: 'ecdsa-p384',
  parentId: ''
}

export const DEFAULT_ISSUE = {
  profile: 'server',
  commonName: '',
  organization: 'Sulfur',
  organizationalUnit: '',
  dns: '',
  ips: '',
  uris: '',
  role: 'Operator',
  validityDays: 825,
  keyAlgorithm: 'ecdsa-p384'
}

// --- ACME ---------------------------------------------------------------------------------------

/** Réglages du serveur ACME de Sulfur. */
export const DEFAULT_ACME_SERVER = {
  authorityId: '',
  host: '0.0.0.0',
  port: 14000,
  tls: true,
  /** 'challenges' : défis http-01 / dns-01 vérifiés ; 'auto' : commandes acceptées sans défi (essais). */
  validation: 'challenges',
  /** Port interrogé pour les défis http-01 (80 selon la RFC ; autre valeur pour les essais). */
  http01Port: 80,
  validityDays: 90,
  profile: 'server',
  /**
   * Clés recommandées seulement (groupes Post-Quantique et Classique : ML-DSA-87, P-384, P-521,
   * RSA ≥ 3072) : une demande en P-256 ou RSA 2048 est refusée.
   */
  recommendedKeys: true
}

/** Profils proposés pour les certificats délivrés par le serveur ACME. */
export const ACME_SERVER_PROFILES = ['server', 'serverClient', 'client']

/** Annuaires proposés. */
export const ACME_DIRECTORIES = {
  letsencrypt: 'https://acme-v02.api.letsencrypt.org/directory',
  letsencryptStaging: 'https://acme-staging-v02.api.letsencrypt.org/directory'
}

/** Demande de certificat du client ACME. */
export const DEFAULT_ACME_REQUEST = {
  accountId: '',
  dns: '',
  ips: '',
  keyAlgorithm: 'ecdsa-p384',
  challenge: 'http-01',
  http01Port: 80
}
