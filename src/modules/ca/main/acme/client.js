/**
 * Client ACME (RFC 8555), comme Certbot : Sulfur obtient un certificat d'une autorité externe
 * (Let's Encrypt, step-ca, serveur ACME d'une entreprise ou de Sulfur…).
 *
 * Comptes enregistrés dans `<dataDir>/accounts/<id>.json` (+ `<id>.key.pem`, clé ES256, droits 600).
 * Une commande à la fois : défis http-01 (serveur HTTP temporaire sur le port choisi) ou dns-01
 * (enregistrements TXT affichés, à créer avant de poursuivre), clé et CSR générées ici, chaîne
 * téléchargée puis rangée sous l'autorité émettrice (importée sans clé, voir `storeExternal`).
 */

import fs from 'fs/promises'
import http from 'http'
import https from 'https'
import net from 'net'
import path from 'path'
import { generateKeyPairSync, randomBytes } from 'crypto'
import * as x509 from '@peculiar/x509'
import { KEY_ALGORITHMS, REVOCATION_REASONS } from '../../shared/constants'
import { t } from '../../shared/i18n'
import { exportPrivateKey, generateKeys, isDnsName, signingAlgorithm } from '../certificates'
import { b64url, dnsTxtValue, keyAuthorization, publicJwk, signEab, signJws } from './jws'

const REQUEST_TIMEOUT = 30_000
const POLL_INTERVAL = 2_000
const POLL_TIMEOUT = 180_000
const MAX_LOG = 200

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Annulation demandée par l'utilisateur. */
class Cancelled extends Error {}

/**
 * Requête HTTP(S) : { status, headers, body (Buffer) }. `trust` : null (autorités du système),
 * PEM des autorités de confiance, ou 'insecure' (certificat non vérifié, essais).
 */
function request(url, { method = 'GET', body, headers = {}, trust = null } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url)
    const secure = target.protocol === 'https:'
    const options = { method, headers: { 'User-Agent': 'Sulfur ACME client', ...headers }, timeout: REQUEST_TIMEOUT }
    if (secure && trust === 'insecure') options.rejectUnauthorized = false
    else if (secure && trust) options.ca = trust
    const req = (secure ? https : http).request(target, options, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error(t('ca.errors.acme.timeout', { url }))))
    req.on('error', (err) =>
      reject(
        new Error(
          /certificate|self.signed|CERT_/i.test(err.code ?? err.message)
            ? t('ca.errors.acme.untrusted', { url, message: err.message })
            : t('ca.errors.acme.unreachable', { url, message: err.message })
        )
      )
    )
    if (body) req.write(body)
    req.end()
  })
}

const json = (res) => {
  try {
    return JSON.parse(res.body.toString('utf8') || 'null')
  } catch {
    return null
  }
}

/** Message d'une réponse d'erreur ACME (problem+json). */
function problemOf(res) {
  const problem = json(res)
  const type = String(problem?.type ?? '').replace('urn:ietf:params:acme:error:', '')
  return { type, message: problem?.detail ? `${type || res.status}: ${problem.detail}` : `HTTP ${res.status}` }
}

/** Session ACME : annuaire, jetons anti-rejeu, requêtes signées par la clé du compte. */
export class AcmeSession {
  nonce = null
  directory = null

  constructor({ directoryUrl, keyPem, accountUrl = null, trust = null }) {
    this.directoryUrl = directoryUrl
    this.keyPem = keyPem
    this.accountUrl = accountUrl
    this.trust = trust
  }

  async init() {
    if (this.directory) return this.directory
    const res = await request(this.directoryUrl, { trust: this.trust })
    const directory = json(res)
    if (res.status !== 200 || !directory?.newNonce || !directory?.newAccount || !directory?.newOrder) {
      throw new Error(t('ca.errors.acme.badDirectory', { url: this.directoryUrl }))
    }
    this.directory = directory
    return directory
  }

  async freshNonce() {
    const res = await request(this.directory.newNonce, { method: 'HEAD', trust: this.trust })
    const nonce = res.headers['replay-nonce']
    if (!nonce) throw new Error(t('ca.errors.acme.noNonce'))
    return nonce
  }

  /**
   * POST signé (payload objet, ou '' pour POST-as-GET). `useJwk` : clé publique dans l'en-tête
   * (création de compte, révocation par la clé du certificat), sinon identifiant du compte.
   * Un jeton refusé (badNonce) est renouvelé et la requête rejouée.
   */
  async post(url, payload, { useJwk = false, key = this.keyPem } = {}) {
    await this.init()
    for (let attempt = 0; attempt < 3; attempt++) {
      const nonce = this.nonce ?? (await this.freshNonce())
      this.nonce = null
      const header = { nonce, url, ...(useJwk ? { jwk: publicJwk(key) } : { kid: this.accountUrl }) }
      const body = JSON.stringify(signJws(key, header, payload))
      const res = await request(url, {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/jose+json' },
        trust: this.trust
      })
      this.nonce = res.headers['replay-nonce'] ?? null
      if (res.status < 400) return res
      const problem = problemOf(res)
      if (problem.type === 'badNonce' && attempt < 2) continue
      const error = new Error(problem.message)
      error.acmeType = problem.type
      throw error
    }
    throw new Error(t('ca.errors.acme.badNonce'))
  }
}

/**
 * Comptes et commandes du client ACME. `store` : magasin des autorités ; `dataDir` : dossier des
 * comptes ; `onStatus(status)` : état de la commande en cours, diffusé à l'interface.
 */
export class AcmeClient {
  current = null
  waitingDns = null
  cancelled = false

  constructor({ store, dataDir, onStatus = () => {} }) {
    this.store = store
    this.dataDir = dataDir
    this.onStatus = onStatus
  }

  // --- Comptes ----------------------------------------------------------------------------------

  accountFile(id, ext = '.json') {
    if (!/^[\w-]+$/.test(String(id))) throw new Error(t('ca.errors.acme.unknownAccount'))
    return path.join(this.dataDir, 'accounts', `${id}${ext}`)
  }

  async listAccounts() {
    let files
    try {
      files = (await fs.readdir(path.join(this.dataDir, 'accounts'))).filter((f) => f.endsWith('.json'))
    } catch {
      return []
    }
    const out = []
    for (const file of files) {
      try {
        out.push(JSON.parse(await fs.readFile(path.join(this.dataDir, 'accounts', file), 'utf8')))
      } catch {
        // compte illisible : ignoré
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name))
  }

  async account(id) {
    try {
      const account = JSON.parse(await fs.readFile(this.accountFile(id), 'utf8'))
      return { account, keyPem: await fs.readFile(this.accountFile(id, '.key.pem'), 'utf8') }
    } catch {
      throw new Error(t('ca.errors.acme.unknownAccount'))
    }
  }

  /** Confiance accordée au serveur d'un compte : autorités du système, d'une autorité de Sulfur, ou aucune. */
  async trustOf(account) {
    if (account.trust === 'insecure') return 'insecure'
    if (account.trust && account.trust !== 'system') return (await this.store.chain(account.trust)).join('\n')
    return null
  }

  /**
   * Crée un compte auprès d'un serveur ACME : nom, annuaire, adresse e-mail, acceptation des
   * conditions, rattachement externe facultatif (EAB : identifiant et clé HMAC), confiance.
   */
  async createAccount({ name, directoryUrl, email, agree, eabKid, eabHmacKey, trust = 'system' }) {
    const url = String(directoryUrl ?? '').trim()
    if (!/^https?:\/\/\S+$/.test(url)) throw new Error(t('ca.errors.acme.invalidDirectory'))
    const contact = String(email ?? '').trim()
    if (contact && !/^[^@\s]+@[^@\s]+$/.test(contact)) throw new Error(t('ca.errors.invalidEmail'))
    const id = randomBytes(6).toString('hex')
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const keyPem = privateKey.export({ type: 'pkcs8', format: 'pem' })
    const account = {
      id,
      name: String(name ?? '').trim() || new URL(url).host,
      directoryUrl: url,
      email: contact,
      trust: trust || 'system',
      accountUrl: null,
      createdAt: new Date().toISOString()
    }
    const session = new AcmeSession({ directoryUrl: url, keyPem, trust: await this.trustOf(account) })
    const directory = await session.init()
    if (directory.meta?.termsOfService && !agree) {
      throw new Error(t('ca.errors.acme.mustAgree', { url: directory.meta.termsOfService }))
    }
    const payload = { termsOfServiceAgreed: !!agree, ...(contact ? { contact: [`mailto:${contact}`] } : {}) }
    if (eabKid || eabHmacKey) {
      payload.externalAccountBinding = signEab({
        kid: String(eabKid ?? '').trim(),
        hmacKey: String(eabHmacKey ?? '').trim(),
        url: directory.newAccount,
        jwk: publicJwk(keyPem)
      })
    } else if (directory.meta?.externalAccountRequired) {
      throw new Error(t('ca.errors.acme.eabRequired'))
    }
    const res = await session.post(directory.newAccount, payload, { useJwk: true })
    account.accountUrl = res.headers.location
    if (!account.accountUrl) throw new Error(t('ca.errors.acme.noLocation'))
    account.termsOfService = directory.meta?.termsOfService ?? null
    await fs.mkdir(path.join(this.dataDir, 'accounts'), { recursive: true })
    await fs.writeFile(this.accountFile(id, '.key.pem'), keyPem, { mode: 0o600 })
    await fs.writeFile(this.accountFile(id), JSON.stringify(account, null, 2))
    return account
  }

  /** Supprime un compte localement (le compte reste chez le serveur ACME). */
  async removeAccount(id) {
    if (this.current?.running && this.current.accountId === id) throw new Error(t('ca.errors.acme.busy'))
    await fs.rm(this.accountFile(id), { force: true })
    await fs.rm(this.accountFile(id, '.key.pem'), { force: true })
  }

  // --- Commande en cours --------------------------------------------------------------------------

  status() {
    return this.current
  }

  changed() {
    this.onStatus(this.current)
  }

  step(step, message, level = 'info') {
    this.current.step = step
    this.current.log.push({ time: new Date().toISOString(), level, message })
    if (this.current.log.length > MAX_LOG) this.current.log.shift()
    this.changed()
  }

  checkCancelled() {
    if (this.cancelled) throw new Cancelled(t('ca.acme.client.cancelled'))
  }

  /** Paramètres de commande vérifiés : identifiants (dns, ip), algorithme, défi, port http-01. */
  normalize(params) {
    const split = (v) => [
      ...new Set(
        String(v ?? '')
          .split(/[\s,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ]
    const identifiers = []
    for (const value of split(params.dns)) {
      if (!isDnsName(value)) throw new Error(t('ca.errors.invalidDns', { value }))
      identifiers.push({ type: 'dns', value: value.toLowerCase() })
    }
    for (const value of split(params.ips)) {
      if (!net.isIP(value)) throw new Error(t('ca.errors.invalidIp', { value }))
      identifiers.push({ type: 'ip', value })
    }
    if (!identifiers.length) throw new Error(t('ca.errors.acme.noIdentifier'))
    if (!KEY_ALGORITHMS.includes(params.keyAlgorithm)) {
      throw new Error(t('ca.errors.unknownKeyAlgorithm', { name: params.keyAlgorithm }))
    }
    const challenge = params.challenge === 'dns-01' ? 'dns-01' : 'http-01'
    if (challenge === 'dns-01' && identifiers.some((i) => i.type === 'ip')) {
      throw new Error(t('ca.errors.acme.dnsForIp'))
    }
    if (challenge === 'http-01' && identifiers.some((i) => i.value.startsWith('*.'))) {
      throw new Error(t('ca.errors.acme.wildcardNeedsDns'))
    }
    const http01Port = Number(params.http01Port ?? 80)
    if (!Number.isInteger(http01Port) || http01Port < 1 || http01Port > 65535) {
      throw new Error(t('ca.errors.acme.invalidPort'))
    }
    return { accountId: params.accountId, identifiers, keyAlgorithm: params.keyAlgorithm, challenge, http01Port }
  }

  /**
   * Lance une commande (en arrière-plan) ; l'état est diffusé à chaque étape. Retourne l'état
   * initial. Une seule commande à la fois.
   */
  async order(params) {
    if (this.current?.running) throw new Error(t('ca.errors.acme.busy'))
    const order = this.normalize(params)
    const { account } = await this.account(order.accountId)
    this.cancelled = false
    this.current = {
      id: randomBytes(4).toString('hex'),
      running: true,
      accountId: account.id,
      accountName: account.name,
      identifiers: order.identifiers,
      challenge: order.challenge,
      step: 'start',
      dnsRecords: null,
      log: [],
      error: null,
      result: null
    }
    this.run(order).catch(() => {})
    return this.current
  }

  /** Défi dns-01 : les enregistrements TXT sont créés, la commande peut se poursuivre. */
  continueDns() {
    if (!this.waitingDns) throw new Error(t('ca.errors.acme.notWaiting'))
    this.waitingDns()
    return this.current
  }

  cancel() {
    if (!this.current?.running) return this.current
    this.cancelled = true
    this.waitingDns?.()
    return this.current
  }

  async run(order) {
    let responder = null
    try {
      const { account, keyPem } = await this.account(order.accountId)
      const session = new AcmeSession({
        directoryUrl: account.directoryUrl,
        keyPem,
        accountUrl: account.accountUrl,
        trust: await this.trustOf(account)
      })
      const directory = await session.init()
      this.step('order', t('ca.acme.client.steps.order', { names: order.identifiers.map((i) => i.value).join(', ') }))
      const created = await session.post(directory.newOrder, { identifiers: order.identifiers })
      const orderUrl = created.headers.location
      let state = json(created)
      if (!orderUrl || !state?.authorizations) throw new Error(t('ca.errors.acme.noLocation'))

      // Autorisations : un défi du type choisi par identifiant (déjà valides : rien à faire).
      const pending = []
      for (const authzUrl of state.authorizations) {
        const authz = json(await session.post(authzUrl, ''))
        if (authz.status === 'valid') continue
        const challenge = authz.challenges?.find((c) => c.type === order.challenge)
        if (!challenge) {
          throw new Error(t('ca.errors.acme.noChallenge', { type: order.challenge, name: authz.identifier?.value }))
        }
        const keyAuth = keyAuthorization(challenge.token, publicJwk(keyPem))
        pending.push({ authzUrl, challenge, keyAuth, name: authz.identifier.value, wildcard: authz.wildcard })
      }
      this.checkCancelled()

      if (pending.length && order.challenge === 'http-01') {
        responder = await this.startResponder(order.http01Port, pending)
        this.step('http01', t('ca.acme.client.steps.http01', { port: order.http01Port }))
      } else if (pending.length) {
        this.current.dnsRecords = pending.map((p) => ({
          name: `_acme-challenge.${p.name}`,
          value: dnsTxtValue(p.keyAuth)
        }))
        this.step('dns01', t('ca.acme.client.steps.dns01', { count: pending.length }))
        await new Promise((resolve) => {
          this.waitingDns = resolve
        })
        this.waitingDns = null
        this.checkCancelled()
      }

      for (const p of pending) await session.post(p.challenge.url, {})
      this.step('validating', t('ca.acme.client.steps.validating'))
      for (const p of pending) {
        const authz = await this.poll(session, p.authzUrl, (a) => a.status !== 'pending' && a.status !== 'processing')
        if (authz.status !== 'valid') {
          const detail = authz.challenges?.find((c) => c.type === order.challenge)?.error?.detail ?? authz.status
          throw new Error(t('ca.errors.acme.challengeFailed', { name: p.name, detail }))
        }
      }
      if (responder) {
        responder.close()
        responder = null
      }

      // Clé et demande de certificat, puis finalisation.
      this.step(
        'finalize',
        t('ca.acme.client.steps.finalize', { algorithm: t(`ca.keyAlgorithms.${order.keyAlgorithm}`) })
      )
      const keys = await generateKeys(order.keyAlgorithm)
      const csr = await x509.Pkcs10CertificateRequestGenerator.create({
        name: `CN=${order.identifiers[0].value.replace(/[,+="\\<>;#]/g, '\\$&')}`,
        keys,
        signingAlgorithm: signingAlgorithm(keys.privateKey),
        extensions: [
          new x509.SubjectAlternativeNameExtension(order.identifiers.map((i) => ({ type: i.type, value: i.value })))
        ]
      })
      state = json(await this.poll(session, orderUrl, (o) => o.status !== 'pending', true))
      if (state.status !== 'ready' && state.status !== 'valid') {
        throw new Error(t('ca.errors.acme.orderState', { status: state.status }))
      }
      if (state.status === 'ready') await session.post(state.finalize, { csr: b64url(Buffer.from(csr.rawData)) })
      state = await this.poll(session, orderUrl, (o) => o.status === 'valid' || o.status === 'invalid')
      if (state.status !== 'valid' || !state.certificate) {
        throw new Error(t('ca.errors.acme.orderState', { status: state.status }))
      }

      this.step('download', t('ca.acme.client.steps.download'))
      const pem = (await session.post(state.certificate, '')).body.toString('utf8')
      const chain = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? []
      const { id, serial } = await this.store.storeExternal({
        chain,
        keyPem: await exportPrivateKey(keys.privateKey),
        profile: 'server',
        meta: {
          acme: {
            accountId: account.id,
            directoryUrl: account.directoryUrl,
            dns: order.identifiers
              .filter((i) => i.type === 'dns')
              .map((i) => i.value)
              .join(', '),
            ips: order.identifiers
              .filter((i) => i.type === 'ip')
              .map((i) => i.value)
              .join(', '),
            keyAlgorithm: order.keyAlgorithm,
            challenge: order.challenge,
            http01Port: order.http01Port
          }
        }
      })
      this.current.result = { authorityId: id, serial }
      this.current.running = false
      this.step('done', t('ca.acme.client.steps.done', { serial }))
    } catch (err) {
      this.current.running = false
      this.current.error = err.message
      this.step(err instanceof Cancelled ? 'cancelled' : 'failed', err.message, 'error')
    } finally {
      responder?.close()
      this.waitingDns = null
    }
  }

  /** Interroge une ressource (POST-as-GET) jusqu'à ce que `done(objet)` soit vrai. */
  async poll(session, url, done, raw = false) {
    const deadline = Date.now() + POLL_TIMEOUT
    for (;;) {
      this.checkCancelled()
      const res = await session.post(url, '')
      const value = json(res)
      if (done(value)) return raw ? res : value
      if (Date.now() > deadline) throw new Error(t('ca.errors.acme.pollTimeout'))
      const retry = Number(res.headers['retry-after'])
      await sleep(Number.isFinite(retry) && retry > 0 ? Math.min(retry * 1000, 10_000) : POLL_INTERVAL)
    }
  }

  /** Serveur HTTP temporaire des défis http-01 (/.well-known/acme-challenge/<jeton>). */
  startResponder(port, pending) {
    const tokens = new Map(pending.map((p) => [p.challenge.token, p.keyAuth]))
    const server = http.createServer((req, res) => {
      const token = req.url?.match(/^\/\.well-known\/acme-challenge\/([\w-]+)$/)?.[1]
      const keyAuth = token && tokens.get(token)
      if (!keyAuth) {
        res.writeHead(404)
        return res.end()
      }
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
      res.end(keyAuth)
    })
    return new Promise((resolve, reject) => {
      server.once('error', (err) =>
        reject(
          new Error(
            err.code === 'EADDRINUSE' || err.code === 'EACCES'
              ? t('ca.errors.acme.http01Port', { port, message: err.code })
              : err.message
          )
        )
      )
      server.listen(port, '0.0.0.0', () => resolve(server))
    })
  }

  /** Paramètres de renouvellement d'un certificat obtenu par ACME (mêmes noms, même compte). */
  async renewParams(authorityId, serial) {
    const meta = await this.store.issuedInfo(authorityId, serial)
    if (!meta?.acme?.accountId) throw new Error(t('ca.errors.acme.notAcme'))
    const { accountId, dns, ips, keyAlgorithm, challenge, http01Port } = meta.acme
    return { accountId, dns, ips, keyAlgorithm, challenge, http01Port }
  }

  /** Révoque un certificat obtenu par ACME auprès de son autorité, puis le note révoqué. */
  async revoke(authorityId, serial, reason = 'unspecified') {
    const meta = await this.store.issuedInfo(authorityId, serial)
    if (!meta?.acme?.accountId) throw new Error(t('ca.errors.acme.notAcme'))
    const { account, keyPem } = await this.account(meta.acme.accountId)
    const session = new AcmeSession({
      directoryUrl: account.directoryUrl,
      keyPem,
      accountUrl: account.accountUrl,
      trust: await this.trustOf(account)
    })
    const directory = await session.init()
    const { data } = await this.store.exportFile(authorityId, serial, 'cert-der')
    await session.post(directory.revokeCert, { certificate: b64url(data), reason: REVOCATION_REASONS[reason] ?? 0 })
    if (!(await this.store.issuedInfo(authorityId, serial))?.revoked) {
      await this.store.markRevoked(authorityId, serial, reason)
    }
  }
}
