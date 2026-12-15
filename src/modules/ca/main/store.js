import 'reflect-metadata'
import * as x509 from '@peculiar/x509'
import { X509Certificate as NodeCertificate, randomUUID } from 'crypto'
import fs from 'fs/promises'
import path from 'path'
import { CRL_VALIDITY_DAYS, KEY_ALGORITHMS, REVOCATION_REASONS } from '../shared/constants'
import {
  alternativeNames,
  authorityExtensions,
  describe,
  exportPrivateKey,
  generateKeys,
  importPrivateKey,
  keyMatches,
  leafExtensions,
  parseRequest,
  randomSerial,
  signingAlgorithm,
  subjectName,
  toCertificate,
  validityPeriod
} from './certificates'
import { createPkcs12, readPkcs12 } from './pkcs12'
import { t } from '../shared/i18n'

const isAuthority = (cert) => !!cert.getExtension(x509.BasicConstraintsExtension)?.ca

/** Certificats d'un texte PEM (un ou plusieurs blocs, dans l'ordre du texte). */
function readCertificates(text) {
  const blocks = String(text ?? '').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g)
  return (blocks ?? [String(text ?? '').trim()]).map((pem) => toCertificate(pem))
}

/** Profil d'un certificat final importé, déduit de ses usages étendus et de son rôle Modbus. */
function profileOf(cert) {
  const info = describe(cert)
  if (info.role) return 'modbus'
  const server = info.extendedKeyUsages.includes('serverAuth')
  const client = info.extendedKeyUsages.includes('clientAuth')
  if (server && client) return info.uris.some((u) => u.startsWith('urn:')) ? 'opcua' : 'serverClient'
  return client ? 'client' : 'server'
}

const safeName = (s) =>
  String(s)
    .replace(/[^a-zA-Z0-9@._-]+/g, '_')
    .slice(0, 60) || 'certificate'

/**
 * Autorités de certification enregistrées dans `<root>/<id>/` :
 *   authority.json   { id, parentId, createdAt, imported, crlNumber }
 *   ca.pem           certificat de l'autorité
 *   ca.key.pem       clé privée (PKCS#8, droits 600) ; absente pour une autorité importée sans
 *                    sa clé (certificat seul : chaîne de confiance, aucune signature)
 *   crl.pem          dernière liste de révocation (autorités avec clé)
 *   issued/<n° de série>.json | .pem | .key.pem   certificats émis (clé absente pour une CSR signée
 *                    ou pour un certificat importé sans sa clé)
 */
export class CertificateAuthorities {
  constructor(root) {
    this.root = root
  }

  dir(id) {
    if (!/^[a-zA-Z0-9-]+$/.test(String(id))) throw new Error(t('ca.errors.unknownAuthority'))
    return path.join(this.root, id)
  }

  async readJson(file) {
    return JSON.parse(await fs.readFile(file, 'utf8'))
  }

  async ids() {
    try {
      const entries = await fs.readdir(this.root, { withFileTypes: true })
      return entries.filter((e) => e.isDirectory()).map((e) => e.name)
    } catch {
      return []
    }
  }

  /**
   * Autorité chargée pour signer : { meta, cert (x509), pem, privateKey (CryptoKey) }. Une autorité
   * importée sans sa clé privée ne peut pas signer.
   */
  async load(id) {
    const dir = this.dir(id)
    let meta, pem
    try {
      ;[meta, pem] = await Promise.all([
        this.readJson(path.join(dir, 'authority.json')),
        fs.readFile(path.join(dir, 'ca.pem'), 'utf8')
      ])
    } catch {
      throw new Error(t('ca.errors.unknownAuthority'))
    }
    let keyPem
    try {
      keyPem = await fs.readFile(path.join(dir, 'ca.key.pem'), 'utf8')
    } catch {
      throw new Error(t('ca.errors.noAuthorityKey'))
    }
    const { privateKey } = await importPrivateKey(keyPem)
    return { meta, cert: toCertificate(pem), pem, privateKey }
  }

  /** Certificats émis par une autorité, du plus récent au plus ancien. */
  async issued(id) {
    const dir = path.join(this.dir(id), 'issued')
    let files
    try {
      files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json'))
    } catch {
      return []
    }
    const out = []
    for (const file of files) {
      try {
        const meta = await this.readJson(path.join(dir, file))
        const pem = await fs.readFile(path.join(dir, `${meta.serial}.pem`), 'utf8')
        const info = describe(pem)
        out.push({
          ...meta,
          certificate: info,
          status: meta.revoked ? 'revoked' : info.expired ? 'expired' : 'valid'
        })
      } catch {
        // fichier incomplet : ignoré
      }
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  /** Toutes les autorités, avec leurs certificats émis. */
  async list() {
    const out = []
    for (const id of await this.ids()) {
      try {
        const dir = this.dir(id)
        const meta = await this.readJson(path.join(dir, 'authority.json'))
        const certificate = describe(await fs.readFile(path.join(dir, 'ca.pem'), 'utf8'))
        let crl = null
        try {
          const list = new x509.X509Crl(await fs.readFile(path.join(dir, 'crl.pem'), 'utf8'))
          crl = { thisUpdate: list.thisUpdate.toISOString(), nextUpdate: list.nextUpdate?.toISOString() ?? null }
        } catch {
          // pas encore de CRL
        }
        const hasKey = await fs.access(path.join(dir, 'ca.key.pem')).then(
          () => true,
          () => false
        )
        out.push({ ...meta, hasKey, certificate, crl, issued: await this.issued(id) })
      } catch {
        // autorité illisible : ignorée
      }
    }
    // Racines d'abord, puis leurs intermédiaires.
    return out.sort(
      (a, b) =>
        (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0) || a.certificate.commonName.localeCompare(b.certificate.commonName)
    )
  }

  /** Enregistre une autorité ; `keyPem` null : certificat seul (ni signature, ni CRL). */
  async save(id, meta, pem, keyPem) {
    const dir = this.dir(id)
    await fs.mkdir(path.join(dir, 'issued'), { recursive: true })
    if (keyPem) await fs.writeFile(path.join(dir, 'ca.key.pem'), keyPem, { mode: 0o600 })
    await fs.writeFile(path.join(dir, 'ca.pem'), pem)
    await fs.writeFile(path.join(dir, 'authority.json'), JSON.stringify(meta, null, 2))
    if (keyPem) await this.writeCrl(id)
  }

  /**
   * Nouvelle autorité : racine auto-signée, ou intermédiaire signée par `parentId` (longueur de
   * chemin 0 : elle n'émet que des certificats finaux).
   */
  async createAuthority(params) {
    if (!KEY_ALGORITHMS.includes(params.keyAlgorithm))
      throw new Error(t('ca.errors.unknownKeyAlgorithm', { name: params.keyAlgorithm }))
    const subject = subjectName(params)
    const parent = params.parentId ? await this.load(params.parentId) : null
    if (parent && parent.cert.getExtension(x509.BasicConstraintsExtension)?.pathLength === 0)
      throw new Error(t('ca.errors.parentCannotSign'))
    const keys = await generateKeys(params.keyAlgorithm)
    const { notBefore, notAfter } = validityPeriod(params.validityDays, parent?.cert)
    const extensions = await authorityExtensions(keys.publicKey, parent?.cert, parent ? 0 : undefined)
    const serialNumber = randomSerial()
    const cert = parent
      ? await x509.X509CertificateGenerator.create({
          serialNumber,
          subject,
          issuer: parent.cert.subjectName,
          notBefore,
          notAfter,
          publicKey: keys.publicKey,
          signingKey: parent.privateKey,
          signingAlgorithm: signingAlgorithm(parent.privateKey),
          extensions
        })
      : await x509.X509CertificateGenerator.createSelfSigned({
          serialNumber,
          name: subject,
          notBefore,
          notAfter,
          keys,
          signingAlgorithm: signingAlgorithm(keys.privateKey),
          extensions
        })
    const id = randomUUID()
    const meta = {
      id,
      parentId: parent?.meta.id ?? null,
      createdAt: new Date().toISOString(),
      imported: false,
      crlNumber: 0
    }
    await this.save(id, meta, cert.toString('pem'), await exportPrivateKey(keys.privateKey))
    if (parent) await this.recordIssued(parent.meta.id, cert, null, 'authority')
    return id
  }

  /**
   * Import d'un certificat existant, et de sa clé privée si elle est connue (PEM, chiffrée ou non).
   * Certificat d'autorité : l'autorité est ajoutée ; sans clé, elle sert de chaîne de confiance mais
   * ne signe rien, et la réimporter avec sa clé lui rend la signature. Certificat final déjà signé :
   * il est rangé parmi les certificats émis de son autorité (`importIssued`), et les certificats
   * suivants du texte (chaîne) sont importés comme autorités sans clé si `chain`.
   * Retourne l'identifiant de l'autorité ajoutée, ou de l'autorité émettrice du certificat final.
   */
  async importAuthority({ certificate, privateKey, passphrase, chain = true }) {
    let certs
    try {
      certs = readCertificates(certificate)
    } catch (err) {
      throw new Error(t('ca.errors.invalidCertificate', { message: err.message }), { cause: err })
    }
    const keyText = String(privateKey ?? '').trim()
    const key = keyText ? await importPrivateKey(keyText, passphrase) : null
    const [main, ...rest] = certs
    if (!isAuthority(main)) return (await this.importIssued(main, key, chain ? rest : [])).id
    return (await this.addAuthority(main, key)).id
  }

  /**
   * Import d'un fichier PKCS#12 (.p12 / .pfx, `data` en base 64) : l'autorité de la clé privée
   * (ou, sans clé, la première autorité du fichier). Si la clé est celle d'un certificat final déjà
   * signé, ce certificat est rangé sous son autorité émettrice (`importIssued`). `chain` : les autres
   * autorités du fichier (chaîne) sont aussi importées, sans clé, si elles ne sont pas déjà présentes.
   * Retourne { id, chain: nombre d'autorités de la chaîne ajoutées, serial (certificat final) }.
   */
  async importPkcs12({ data, password = '', chain = true }) {
    const content = readPkcs12(Buffer.from(String(data ?? ''), 'base64'), password)
    const certificates = content.certificates.map((c) => ({ ...c, cert: toCertificate(Buffer.from(c.der)) }))
    let main = null
    let key = null
    for (const entry of content.keys) {
      const candidate = await importPrivateKey(x509.PemConverter.encode(entry.der, 'PRIVATE KEY'))
      const owner =
        certificates.find((c) => entry.localKeyId && c.localKeyId === entry.localKeyId) ??
        certificates.find((c) => keyMatches(candidate.keyObject, c.cert))
      if (owner && (!main || isAuthority(owner.cert))) {
        main = owner
        key = candidate
        if (isAuthority(owner.cert)) break
      }
    }
    main ??= certificates.find((c) => isAuthority(c.cert)) ?? certificates[0]
    if (!main) throw new Error(t('ca.errors.p12.empty'))
    if (!isAuthority(main.cert)) {
      const others = chain ? certificates.filter((c) => c !== main).map((c) => c.cert) : []
      return this.importIssued(main.cert, key, others)
    }
    const { id } = await this.addAuthority(main.cert, key)
    let added = 0
    if (chain) {
      for (const entry of certificates) {
        if (entry === main || !isAuthority(entry.cert)) continue
        try {
          if ((await this.addAuthority(entry.cert, null)).created) added++
        } catch {
          // déjà présente : ignorée
        }
      }
    }
    return { id, chain: added }
  }

  /**
   * Ajoute une autorité (certificat x509, clé importée ou null). Une autorité déjà présente sans clé
   * reçoit la clé fournie. L'autorité est rattachée à son émetteur s'il est enregistré ici, et les
   * autorités qu'elle a émises (importées avant elle) lui sont rattachées.
   * Retourne { id, created }.
   */
  async addAuthority(cert, key) {
    if (!cert.getExtension(x509.BasicConstraintsExtension)?.ca) throw new Error(t('ca.errors.notAuthority'))
    if (key && !keyMatches(key.keyObject, cert)) throw new Error(t('ca.errors.keyMismatch'))
    const info = describe(cert)
    const all = await this.list()
    const existing = all.find((a) => a.certificate.thumbprint === info.thumbprint)
    if (existing) {
      if (!key || existing.hasKey) throw new Error(t('ca.errors.alreadyImported'))
      await fs.writeFile(path.join(this.dir(existing.id), 'ca.key.pem'), key.pem, { mode: 0o600 })
      await this.writeCrl(existing.id)
      return { id: existing.id, created: false }
    }
    const parent = info.selfSigned ? null : all.find((a) => a.certificate.subject === info.issuer)
    const id = randomUUID()
    const meta = { id, parentId: parent?.id ?? null, createdAt: new Date().toISOString(), imported: true, crlNumber: 0 }
    await this.save(id, meta, cert.toString('pem'), key?.pem ?? null)
    for (const orphan of all) {
      if (orphan.parentId || orphan.certificate.selfSigned || orphan.certificate.issuer !== info.subject) continue
      const file = path.join(this.dir(orphan.id), 'authority.json')
      await fs.writeFile(file, JSON.stringify({ ...(await this.readJson(file)), parentId: id }, null, 2))
    }
    return { id, created: true }
  }

  /**
   * Range un certificat final déjà signé (par une autorité de Sulfur ou externe) parmi les
   * certificats émis de son autorité émettrice, avec sa clé privée si elle est fournie (`key` : clé
   * importée, ou null). `chain` : certificats d'autorité importés d'abord, sans clé, s'ils ne sont
   * pas présents. L'autorité émettrice doit être présente : nom et signature sont vérifiés. Un
   * certificat déjà rangé sans clé reçoit la clé fournie. Profil déduit des usages du certificat.
   * Retourne { id (autorité émettrice), serial, chain: nombre d'autorités ajoutées }.
   */
  async importIssued(cert, key, chain = []) {
    if (key && !keyMatches(key.keyObject, cert)) throw new Error(t('ca.errors.keyMismatch'))
    let added = 0
    for (const authority of chain) {
      if (!isAuthority(authority)) continue
      try {
        if ((await this.addAuthority(authority, null)).created) added++
      } catch {
        // déjà présente : ignorée
      }
    }
    const issuer = await this.issuerOf(cert)
    if (!issuer) throw new Error(t('ca.errors.issuerUnknown', { issuer: cert.issuer }))
    const serial = cert.serialNumber.toLowerCase()
    const previous = await this.issuedInfo(issuer.id, serial)
    if (previous && (!key || previous.hasKey)) throw new Error(t('ca.errors.certificateAlreadyImported'))
    await this.recordIssued(
      issuer.id,
      cert,
      key?.pem ?? null,
      previous?.profile ?? profileOf(cert),
      previous ? {} : { source: 'import' }
    )
    return { id: issuer.id, serial, chain: added }
  }

  /** Autorité enregistrée qui a signé `cert` (nom de l'émetteur et signature vérifiés), ou null. */
  async issuerOf(cert) {
    const leaf = new NodeCertificate(Buffer.from(cert.rawData))
    for (const authority of await this.list()) {
      if (authority.certificate.subject !== cert.issuer) continue
      const ca = new NodeCertificate(await fs.readFile(path.join(this.dir(authority.id), 'ca.pem')))
      if (!leaf.checkIssued(ca)) continue
      let valid
      try {
        valid = leaf.verify(ca.publicKey)
      } catch {
        // Signature que cette version de Node ne sait pas vérifier : émetteur reconnu par son nom
        // et ses identifiants de clé (checkIssued).
        valid = true
      }
      if (valid) return authority
    }
    return null
  }

  async removeAuthority(id) {
    const children = (await this.list()).filter((a) => a.parentId === id)
    if (children.length) throw new Error(t('ca.errors.hasChildren', { count: children.length }))
    await fs.rm(this.dir(id), { recursive: true, force: true })
  }

  /**
   * Enregistre un certificat émis. `extra` : informations ajoutées à sa fiche (`source` : 'acme'
   * pour un certificat obtenu ou délivré par ACME ; `acme` : commande du client ACME ;
   * `acmeServer` : compte qui l'a commandé au serveur ACME). Un certificat déjà enregistré (délivré
   * par le serveur ACME de Sulfur puis rangé par son client) garde sa fiche, complétée.
   */
  async recordIssued(id, cert, keyPem, profile, extra = {}) {
    const dir = path.join(this.dir(id), 'issued')
    await fs.mkdir(dir, { recursive: true })
    const serial = cert.serialNumber.toLowerCase()
    if (keyPem) await fs.writeFile(path.join(dir, `${serial}.key.pem`), keyPem, { mode: 0o600 })
    await fs.writeFile(path.join(dir, `${serial}.pem`), cert.toString('pem'))
    const previous = await this.readJson(path.join(dir, `${serial}.json`)).catch(() => ({}))
    const meta = {
      revoked: null,
      ...previous,
      serial,
      profile,
      createdAt: previous.createdAt ?? new Date().toISOString(),
      hasKey: !!keyPem || !!previous.hasKey,
      ...extra
    }
    await fs.writeFile(path.join(dir, `${serial}.json`), JSON.stringify(meta, null, 2))
    return serial
  }

  /**
   * Émet un certificat final (clé générée par l'autorité). `params` : profil, sujet, noms
   * alternatifs (dns, ips, uris), rôle Modbus, validité en jours, algorithme de clé.
   */
  async issue(id, params) {
    const { cert, keyPem } = await this.createLeaf(id, params)
    return this.recordIssued(id, cert, keyPem, params.profile)
  }

  /**
   * Certificat final non enregistré (certificat TLS du serveur ACME, recréé à chaque démarrage) :
   * { certPem, keyPem, chain: PEM des autorités, de l'émettrice à la racine }.
   */
  async ephemeralCertificate(id, params) {
    const { cert, keyPem } = await this.createLeaf(id, params)
    return { certPem: cert.toString('pem'), keyPem, chain: await this.chain(id) }
  }

  /** Crée un certificat final et sa clé (sans l'enregistrer) : { cert, keyPem }. */
  async createLeaf(id, params) {
    const authority = await this.load(id)
    if (!KEY_ALGORITHMS.includes(params.keyAlgorithm))
      throw new Error(t('ca.errors.unknownKeyAlgorithm', { name: params.keyAlgorithm }))
    const subject = subjectName(params)
    const names = alternativeNames(params)
    const { notBefore, notAfter } = validityPeriod(params.validityDays, authority.cert)
    const keys = await generateKeys(params.keyAlgorithm)
    const cert = await x509.X509CertificateGenerator.create({
      serialNumber: randomSerial(),
      subject,
      issuer: authority.cert.subjectName,
      notBefore,
      notAfter,
      publicKey: keys.publicKey,
      signingKey: authority.privateKey,
      signingAlgorithm: signingAlgorithm(authority.privateKey),
      extensions: await leafExtensions({
        profile: params.profile,
        publicKey: keys.publicKey,
        issuerCert: authority.cert,
        names,
        role: params.role,
        rsa: params.keyAlgorithm.startsWith('rsa')
      })
    })
    return { cert, keyPem: await exportPrivateKey(keys.privateKey) }
  }

  /**
   * Signe une demande (CSR) : sujet et clé publique de la demande ; noms alternatifs de la demande,
   * complétés par ceux saisis. La clé privée reste chez le demandeur.
   */
  async signRequest(id, { csr, profile, validityDays, role, dns, ips, uris, exactNames, meta }) {
    const authority = await this.load(id)
    const request = await parseRequest(csr)
    // `exactNames` (serveur ACME) : exactement les identifiants validés de la commande.
    const names = exactNames
      ? exactNames
      : [...request.names.filter((n) => n.type !== 'email'), ...alternativeNames({ dns, ips, uris })].filter(
          (n, i, all) => all.findIndex((m) => m.type === n.type && m.value === n.value) === i
        )
    const { notBefore, notAfter } = validityPeriod(validityDays, authority.cert)
    const cert = await x509.X509CertificateGenerator.create({
      serialNumber: randomSerial(),
      subject: request.subject,
      issuer: authority.cert.subjectName,
      notBefore,
      notAfter,
      publicKey: request.publicKey,
      signingKey: authority.privateKey,
      signingAlgorithm: signingAlgorithm(authority.privateKey),
      extensions: await leafExtensions({
        profile,
        publicKey: request.publicKey,
        issuerCert: authority.cert,
        names,
        role,
        rsa: request.rsa
      })
    })
    return this.recordIssued(id, cert, null, profile, meta)
  }

  /**
   * Range un certificat obtenu d'une autorité externe (client ACME) : `chain` (PEM, du certificat
   * final à la racine ou à l'intermédiaire). Les autorités de la chaîne sont importées sans clé si
   * elles ne sont pas déjà présentes ; le certificat est rangé sous son émetteur, avec sa clé.
   * Retourne { id (autorité émettrice), serial }.
   */
  async storeExternal({ chain, keyPem, profile = 'server', meta = {} }) {
    const certs = chain.map((pem) => toCertificate(pem))
    if (certs.length < 2) throw new Error(t('ca.errors.acme.noChain'))
    // Autorités de la chaîne, de la plus haute à l'émettrice : chacune se rattache à la précédente.
    let issuerId = null
    for (const cert of certs.slice(1).reverse()) issuerId = await this.ensureAuthority(cert)
    const leaf = certs[0]
    const issuer = (await this.list()).find((a) => a.certificate.subject === leaf.issuer)
    const id = issuer?.id ?? issuerId
    return { id, serial: await this.recordIssued(id, leaf, keyPem, profile, { source: 'acme', ...meta }) }
  }

  /** Identifiant d'une autorité présente (même certificat), ou de la même importée sans clé. */
  async ensureAuthority(cert) {
    const thumbprint = describe(cert).thumbprint
    const existing = (await this.list()).find((a) => a.certificate.thumbprint === thumbprint)
    return existing ? existing.id : (await this.addAuthority(cert, null)).id
  }

  /**
   * Note la révocation d'un certificat sans régénérer de CRL (autorité externe : la révocation est
   * faite par l'autorité, par exemple en ACME).
   */
  async markRevoked(id, serial, reason = 'unspecified') {
    const { file, meta } = await this.issuedMeta(id, serial)
    meta.revoked = { date: new Date().toISOString(), reason }
    await fs.writeFile(file, JSON.stringify(meta, null, 2))
  }

  /** Fiche d'un certificat émis (sans erreur s'il est absent : null). */
  async issuedInfo(id, serial) {
    try {
      return (await this.issuedMeta(id, serial)).meta
    } catch {
      return null
    }
  }

  async issuedMeta(id, serial) {
    if (!/^[0-9a-f]+$/.test(String(serial))) throw new Error(t('ca.errors.unknownCertificate'))
    const file = path.join(this.dir(id), 'issued', `${serial}.json`)
    try {
      return { file, meta: await this.readJson(file) }
    } catch {
      throw new Error(t('ca.errors.unknownCertificate'))
    }
  }

  /** Révoque un certificat émis et régénère la liste de révocation. */
  async revoke(id, serial, reason = 'unspecified') {
    if (!(reason in REVOCATION_REASONS)) throw new Error(t('ca.errors.unknownReason', { reason }))
    const { file, meta } = await this.issuedMeta(id, serial)
    if (meta.revoked) throw new Error(t('ca.errors.alreadyRevoked'))
    meta.revoked = { date: new Date().toISOString(), reason }
    await fs.writeFile(file, JSON.stringify(meta, null, 2))
    await this.writeCrl(id)
  }

  /** Supprime un certificat émis (un certificat révoqué reste dans la CRL tant qu'il est valide). */
  async removeIssued(id, serial) {
    const { meta } = await this.issuedMeta(id, serial)
    if (meta.revoked) throw new Error(t('ca.errors.revokedKept'))
    const dir = path.join(this.dir(id), 'issued')
    for (const ext of ['.json', '.pem', '.key.pem']) await fs.rm(path.join(dir, `${serial}${ext}`), { force: true })
  }

  /** Génère et enregistre la liste de révocation (CRL v2, numéro incrémenté, validité 30 jours). */
  async writeCrl(id) {
    const authority = await this.load(id)
    const revoked = (await this.issued(id)).filter((c) => c.revoked)
    const crlNumber = (authority.meta.crlNumber ?? 0) + 1
    const now = new Date()
    const crl = await x509.X509CrlGenerator.create({
      issuer: authority.cert.subjectName,
      thisUpdate: now,
      nextUpdate: new Date(now.getTime() + CRL_VALIDITY_DAYS * 86_400_000),
      entries: revoked.map((c) => ({
        serialNumber: c.serial,
        revocationDate: new Date(c.revoked.date),
        // Motif « non précisé » écrit explicitement : sans motif, la bibliothèque écrirait une liste
        // d'extensions vide, interdite par la RFC 5280.
        ...(REVOCATION_REASONS[c.revoked.reason]
          ? { reason: REVOCATION_REASONS[c.revoked.reason] }
          : { extensions: [new x509.Extension('2.5.29.21', false, UNSPECIFIED_REASON)] })
      })),
      signingKey: authority.privateKey,
      signingAlgorithm: signingAlgorithm(authority.privateKey),
      extensions: [
        await x509.AuthorityKeyIdentifierExtension.create(authority.cert),
        new x509.Extension('2.5.29.20', false, crlNumberValue(crlNumber))
      ]
    })
    const dir = this.dir(id)
    await fs.writeFile(path.join(dir, 'crl.pem'), crlPem(crl))
    await fs.writeFile(path.join(dir, 'authority.json'), JSON.stringify({ ...authority.meta, crlNumber }, null, 2))
    return crl
  }

  /** Chaîne PEM de l'autorité jusqu'à la racine (autorités enregistrées ici). */
  async chain(id) {
    const out = []
    const seen = new Set()
    for (let current = id; current && !seen.has(current);) {
      seen.add(current)
      const dir = this.dir(current)
      out.push(await fs.readFile(path.join(dir, 'ca.pem'), 'utf8'))
      current = (await this.readJson(path.join(dir, 'authority.json'))).parentId
    }
    return out
  }

  /**
   * Contenu exporté : { name, data } — `serial` absent : l'autorité elle-même.
   * Formats : cert-pem, cert-der, chain-pem, key-pem, p12 (avec `password`), crl-pem, crl-der.
   */
  async exportFile(id, serial, format, { password = '' } = {}) {
    const dir = this.dir(id)
    if (format === 'crl-pem' || format === 'crl-der') {
      const pem = await fs
        .readFile(path.join(dir, 'crl.pem'), 'utf8')
        .then(standardCrlLabel)
        .catch(async () => crlPem(await this.writeCrl(id)))
      const name = safeName(describe(await fs.readFile(path.join(dir, 'ca.pem'), 'utf8')).commonName)
      return format === 'crl-pem'
        ? { name: `${name}.crl.pem`, data: pem }
        : { name: `${name}.crl`, data: Buffer.from(x509.PemConverter.decodeFirst(pem)) }
    }
    let certPem, keyFile
    if (serial) {
      await this.issuedMeta(id, serial)
      certPem = await fs.readFile(path.join(dir, 'issued', `${serial}.pem`), 'utf8')
      keyFile = path.join(dir, 'issued', `${serial}.key.pem`)
    } else {
      certPem = await fs.readFile(path.join(dir, 'ca.pem'), 'utf8')
      keyFile = path.join(dir, 'ca.key.pem')
    }
    const info = describe(certPem)
    const name = safeName(info.commonName)
    const readKey = () =>
      fs.readFile(keyFile, 'utf8').catch(() => {
        throw new Error(t('ca.errors.noPrivateKey'))
      })
    const chain = serial ? await this.chain(id) : (await this.chain(id)).slice(1)
    switch (format) {
      case 'cert-pem':
        return { name: `${name}.pem`, data: certPem }
      case 'cert-der':
        return { name: `${name}.der`, data: Buffer.from(toCertificate(certPem).rawData) }
      case 'chain-pem':
        return { name: `${name}.chain.pem`, data: [certPem, ...chain].map((p) => p.trim()).join('\n') + '\n' }
      case 'key-pem':
        return { name: `${name}.key.pem`, data: await readKey() }
      case 'p12':
        return {
          name: `${name}.p12`,
          data: createPkcs12({
            certificate: Buffer.from(toCertificate(certPem).rawData),
            chain: chain.map((p) => Buffer.from(toCertificate(p).rawData)),
            privateKey: await readKey(),
            password,
            friendlyName: info.commonName
          })
        }
      default:
        throw new Error(t('ca.errors.unknownFormat', { format }))
    }
  }

  /** Certificat PEM et description détaillée (fenêtre de détails). */
  async details(id, serial) {
    const dir = this.dir(id)
    const pem = serial
      ? (await this.issuedMeta(id, serial), await fs.readFile(path.join(dir, 'issued', `${serial}.pem`), 'utf8'))
      : await fs.readFile(path.join(dir, 'ca.pem'), 'utf8')
    return { pem, certificate: describe(pem) }
  }
}

/** Motif de révocation « non précisé » (CRLReason ::= ENUMERATED, valeur 0). */
const UNSPECIFIED_REASON = Buffer.from([0x0a, 0x01, 0x00])

/**
 * CRL en PEM avec l'en-tête standard « X509 CRL » (RFC 7468) : la bibliothèque écrit « CRL », que
 * refusent OpenSSL et d'autres outils.
 */
const crlPem = (crl) => x509.PemConverter.encode(crl.rawData, 'X509 CRL')
const standardCrlLabel = (pem) => pem.replace(/-----(BEGIN|END) CRL-----/g, '-----$1 X509 CRL-----')

/** Valeur DER d'un entier positif (extension « numéro de CRL »). */
function crlNumberValue(n) {
  let hex = n.toString(16)
  if (hex.length % 2) hex = `0${hex}`
  let bytes = Buffer.from(hex, 'hex')
  if (bytes[0] & 0x80) bytes = Buffer.concat([Buffer.from([0]), bytes])
  return Buffer.concat([Buffer.from([0x02, bytes.length]), bytes])
}
