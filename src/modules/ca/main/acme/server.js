/**
 * Serveur ACME (RFC 8555) adossé à une autorité de Sulfur : Certbot, acme.sh, cert-manager ou un
 * équipement compatible y obtiennent leurs certificats.
 *
 *   GET  /acme/directory                    annuaire
 *   HEAD /acme/new-nonce                    jeton anti-rejeu
 *   POST /acme/new-account                  compte (clé JWK), retrouvé par son empreinte
 *   POST /acme/account/<id>                 consultation, contact, désactivation
 *   POST /acme/new-order                    commande (identifiants dns / ip)
 *   POST /acme/order/<id>[/finalize]        consultation, finalisation (CSR)
 *   POST /acme/authz/<id>, /acme/chall/<id> autorisations et défis (http-01, dns-01)
 *   POST /acme/cert/<id>                    chaîne de certificats (PEM)
 *   POST /acme/revoke-cert                  révocation (clé du compte ou du certificat)
 *
 * Validation des défis : réelle (http-01 sur le port choisi, dns-01 par enregistrement TXT) ou
 * automatique (mode « essais » : toute commande est acceptée sans défi). Les comptes sont gardés
 * d'un démarrage à l'autre (`accounts.json`) ; les commandes en cours, non.
 */

import dns from 'dns/promises'
import http from 'http'
import https from 'https'
import net from 'net'
import os from 'os'
import path from 'path'
import fs from 'fs/promises'
import { createPublicKey, randomBytes } from 'crypto'
import * as x509 from '@peculiar/x509'
import { ACME_SERVER_PROFILES, DEFAULT_ACME_SERVER, REVOCATION_REASONS } from '../../shared/constants'
import { t } from '../../shared/i18n'
import { isDnsName, publicKeyStatus } from '../certificates'
import { AcmeProblem, dnsTxtValue, fromB64url, jwkThumbprint, keyAuthorization, publicJwk, verifyJws } from './jws'

const MAX_BODY = 64 * 1024
const MAX_LOG = 300
const MAX_NONCES = 10_000
const VALIDATION_TIMEOUT = 10_000
/** Durée de vie d'une commande et de ses autorisations (7 jours). */
const ORDER_LIFETIME = 7 * 86_400_000

const id = () => randomBytes(12).toString('base64url')
const REASON_NAMES = Object.fromEntries(Object.entries(REVOCATION_REASONS).map(([name, code]) => [code, name]))

/** Identifiant de commande vérifié : { type: 'dns' | 'ip', value } (noms en minuscules). */
function checkIdentifier(identifier) {
  const type = identifier?.type
  const value = String(identifier?.value ?? '').trim()
  if (type === 'dns' && value && isDnsName(value)) return { type, value: value.toLowerCase() }
  if (type === 'ip' && net.isIP(value)) return { type, value }
  throw new AcmeProblem('rejectedIdentifier', `Unsupported identifier: ${type} ${value}`)
}

/** Lit le corps JSON d'une requête (64 Kio au plus). */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new AcmeProblem('malformed', 'Request too large', 413))
        req.destroy()
      } else chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null)
      } catch {
        reject(new AcmeProblem('malformed', 'Invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

/** Corps d'une réponse http-01 (GET http://<hôte>:<port>/.well-known/acme-challenge/<jeton>). */
function fetchHttp01(host, port, token) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      {
        host,
        port,
        path: `/.well-known/acme-challenge/${token}`,
        timeout: VALIDATION_TIMEOUT,
        headers: { Host: net.isIPv6(host) ? `[${host}]` : host }
      },
      (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          body += chunk
          if (body.length > 4096) res.destroy()
        })
        res.on('end', () => resolve({ status: res.statusCode, body }))
      }
    )
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
  })
}

export class AcmeServer {
  server = null
  config = null
  accounts = new Map()
  orders = new Map()
  authzs = new Map()
  challenges = new Map()
  nonces = new Set()
  log = []
  tlsChain = null

  /**
   * `store` : magasin des autorités ; `dataDir` : dossier du serveur (comptes) ; `onStatus`,
   * `onLog` : diffusion à l'interface. `resolveTxt` et `fetchHttp01` sont remplaçables (tests).
   */
  constructor({ store, dataDir, onStatus = () => {}, onLog = () => {}, resolveTxt, httpFetch } = {}) {
    this.store = store
    this.dataDir = dataDir
    this.onStatus = onStatus
    this.onLog = onLog
    this.resolveTxt = resolveTxt ?? ((name) => dns.resolveTxt(name))
    this.httpFetch = httpFetch ?? fetchHttp01
  }

  get running() {
    return !!this.server
  }

  status() {
    const c = this.config
    return {
      running: this.running,
      config: c,
      directoryUrl: c ? `${c.tls ? 'https' : 'http'}://${this.publicHost()}:${c.port}/acme/directory` : null,
      accounts: this.accounts.size,
      orders: this.orders.size
    }
  }

  /** Nom d'hôte affiché dans l'adresse de l'annuaire (le nom du PC si le serveur écoute partout). */
  publicHost() {
    const host = this.config?.host
    return !host || host === '0.0.0.0' || host === '::' ? os.hostname().toLowerCase() : host
  }

  addLog(level, message) {
    const entry = { time: new Date().toISOString(), level, message }
    this.log.push(entry)
    if (this.log.length > MAX_LOG) this.log.shift()
    this.onLog(entry)
  }

  logs() {
    return this.log
  }

  clearLogs() {
    this.log = []
    return this.log
  }

  /** Réglages vérifiés (autorité avec clé, ports, mode de validation, profil, validité). */
  async normalize(input) {
    const config = { ...DEFAULT_ACME_SERVER, ...input }
    const authority = (await this.store.list()).find((a) => a.id === config.authorityId)
    if (!authority) throw new Error(t('ca.errors.acme.chooseAuthority'))
    if (!authority.hasKey) throw new Error(t('ca.errors.noAuthorityKey'))
    for (const key of ['port', 'http01Port']) {
      const port = Number(config[key])
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(t('ca.errors.acme.invalidPort'))
      config[key] = port
    }
    if (!['challenges', 'auto'].includes(config.validation)) config.validation = 'challenges'
    if (!ACME_SERVER_PROFILES.includes(config.profile)) config.profile = 'server'
    config.validityDays = Math.round(Number(config.validityDays))
    if (!Number.isInteger(config.validityDays) || config.validityDays < 1 || config.validityDays > 3650) {
      throw new Error(t('ca.errors.acme.invalidValidity'))
    }
    config.host = String(config.host ?? '').trim() || '0.0.0.0'
    config.tls = config.tls !== false
    config.recommendedKeys = config.recommendedKeys !== false
    return config
  }

  async start(input) {
    if (this.server) await this.stop()
    const config = await this.normalize(input)
    await this.loadAccounts()
    let tlsOptions = null
    if (config.tls) {
      // Certificat TLS du serveur, signé par l'autorité choisie (non enregistré, recréé à chaque démarrage).
      const ips = [
        ...new Set(
          Object.values(os.networkInterfaces())
            .flat()
            .filter((a) => a && (a.family === 'IPv4' || a.family === 4))
            .map((a) => a.address)
        )
      ]
      const hostname = os.hostname().toLowerCase()
      const names = [...new Set([hostname, 'localhost', ...(isDnsName(config.host) ? [config.host] : [])])]
      const leaf = await this.store.ephemeralCertificate(config.authorityId, {
        profile: 'server',
        commonName: 'Sulfur ACME server',
        organization: 'Sulfur',
        dns: names.filter(isDnsName),
        ips: [...ips, ...(net.isIP(config.host) && config.host !== '0.0.0.0' ? [config.host] : [])],
        validityDays: 30,
        keyAlgorithm: 'ecdsa-p384'
      })
      tlsOptions = { key: leaf.keyPem, cert: [leaf.certPem, ...leaf.chain].join('\n') }
      this.tlsChain = leaf.chain
    }
    const handler = (req, res) => this.handle(req, res, config)
    const server = config.tls ? https.createServer(tlsOptions, handler) : http.createServer(handler)
    await new Promise((resolve, reject) => {
      server.once('error', (err) =>
        reject(
          new Error(
            err.code === 'EADDRINUSE'
              ? t('ca.errors.acme.portInUse', { port: config.port })
              : err.code === 'EACCES'
                ? t('ca.errors.acme.portDenied', { port: config.port })
                : err.message
          )
        )
      )
      server.listen(config.port, config.host, resolve)
    })
    server.on('error', (err) => this.addLog('error', err.message))
    this.server = server
    this.config = config
    this.orders.clear()
    this.authzs.clear()
    this.challenges.clear()
    this.addLog('info', t('ca.acme.server.started', { url: this.status().directoryUrl }))
    this.onStatus(this.status())
    return this.status()
  }

  async stop() {
    const server = this.server
    if (!server) return this.status()
    this.server = null
    await new Promise((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections?.()
    })
    this.addLog('info', t('ca.acme.server.stopped'))
    this.onStatus(this.status())
    return this.status()
  }

  // --- Comptes ----------------------------------------------------------------------------------

  accountsFile() {
    return path.join(this.dataDir, 'accounts.json')
  }

  async loadAccounts() {
    try {
      const list = JSON.parse(await fs.readFile(this.accountsFile(), 'utf8'))
      this.accounts = new Map(list.map((a) => [a.id, a]))
    } catch {
      this.accounts = new Map()
    }
  }

  async saveAccounts() {
    await fs.mkdir(this.dataDir, { recursive: true })
    await fs.writeFile(this.accountsFile(), JSON.stringify([...this.accounts.values()], null, 2))
  }

  /** Comptes enregistrés (affichage). */
  listAccounts() {
    return [...this.accounts.values()].map(({ id, contact, status, createdAt, thumbprint }) => ({
      id,
      contact,
      status,
      createdAt,
      thumbprint
    }))
  }

  // --- HTTP -------------------------------------------------------------------------------------

  newNonce() {
    const nonce = randomBytes(16).toString('base64url')
    this.nonces.add(nonce)
    if (this.nonces.size > MAX_NONCES) this.nonces.delete(this.nonces.values().next().value)
    return nonce
  }

  async handle(req, res, config) {
    const base = `${config.tls ? 'https' : 'http'}://${req.headers.host ?? `${this.publicHost()}:${config.port}`}`
    const url = new URL(req.url, base)
    const ctx = { base, url: `${base}${url.pathname}`, res }
    const send = (status, body, headers = {}) => {
      res.writeHead(status, {
        'Replay-Nonce': this.newNonce(),
        'Cache-Control': 'no-store',
        Link: `<${base}/acme/directory>;rel="index"`,
        ...(body !== undefined && typeof body !== 'string' ? { 'Content-Type': 'application/json' } : {}),
        ...headers
      })
      res.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body))
    }
    ctx.send = send
    try {
      const route = url.pathname.replace(/\/+$/, '')
      if (route === '/acme/directory' && req.method === 'GET') return send(200, this.directory(base))
      if (route === '/acme/new-nonce' && (req.method === 'HEAD' || req.method === 'GET')) {
        return send(req.method === 'HEAD' ? 200 : 204)
      }
      if (req.method !== 'POST') throw new AcmeProblem('malformed', 'Method not allowed', 405)
      if (!/^application\/jose\+json/.test(req.headers['content-type'] ?? '')) {
        throw new AcmeProblem('malformed', 'Content-Type must be application/jose+json', 415)
      }
      const body = await readBody(req)
      const jws = verifyJws(body, (kid) => this.accountOfKid(kid, base)?.jwk ?? null)
      if (!this.nonces.delete(jws.header.nonce)) throw new AcmeProblem('badNonce', 'Invalid or reused nonce')
      if (jws.header.url !== ctx.url) throw new AcmeProblem('unauthorized', 'JWS url does not match the request')
      ctx.jws = jws
      await this.route(route, ctx, config)
    } catch (err) {
      const problem =
        err instanceof AcmeProblem ? err : new AcmeProblem('serverInternal', err?.message ?? String(err), 500)
      this.addLog(
        problem.status >= 500 ? 'error' : 'warn',
        `${req.method} ${url.pathname} → ${problem.type}: ${problem.message}`
      )
      if (!res.headersSent) {
        send(
          problem.status,
          JSON.stringify({
            type: `urn:ietf:params:acme:error:${problem.type}`,
            detail: problem.message,
            status: problem.status
          }),
          {
            'Content-Type': 'application/problem+json'
          }
        )
      }
    }
  }

  directory(base) {
    return {
      newNonce: `${base}/acme/new-nonce`,
      newAccount: `${base}/acme/new-account`,
      newOrder: `${base}/acme/new-order`,
      revokeCert: `${base}/acme/revoke-cert`,
      keyChange: `${base}/acme/key-change`,
      meta: { website: 'https://github.com/Azerxim/Sulfur' }
    }
  }

  accountOfKid(kid, base) {
    const match = String(kid ?? '').match(/\/acme\/account\/([\w-]+)$/)
    const account = match && this.accounts.get(match[1])
    if (!account || !String(kid).startsWith(base)) return null
    return account
  }

  /** Compte de la requête (signée par `kid`), valide. */
  requireAccount(ctx) {
    const account = ctx.jws.kid && this.accountOfKid(ctx.jws.kid, ctx.base)
    if (!account) throw new AcmeProblem('accountDoesNotExist', 'Request must be signed with an account key (kid)')
    if (account.status !== 'valid') throw new AcmeProblem('unauthorized', 'Account is not valid', 403)
    return account
  }

  async route(route, ctx, config) {
    const { base } = ctx
    let m
    if (route === '/acme/new-account') return this.newAccount(ctx)
    if ((m = route.match(/^\/acme\/account\/([\w-]+)$/))) return this.accountRequest(ctx, m[1])
    if (route === '/acme/new-order') return this.newOrder(ctx, config)
    if ((m = route.match(/^\/acme\/order\/([\w-]+)\/finalize$/))) return this.finalize(ctx, m[1], config)
    if ((m = route.match(/^\/acme\/order\/([\w-]+)$/))) {
      const order = this.ownedOrder(ctx, m[1])
      return ctx.send(200, this.orderView(order, base), { Location: `${base}/acme/order/${order.id}` })
    }
    if ((m = route.match(/^\/acme\/authz\/([\w-]+)$/))) return this.authzRequest(ctx, m[1])
    if ((m = route.match(/^\/acme\/chall\/([\w-]+)$/))) return this.challengeRequest(ctx, m[1], config)
    if ((m = route.match(/^\/acme\/cert\/([\w-]+)$/))) return this.certificate(ctx, m[1])
    if (route === '/acme/revoke-cert') return this.revoke(ctx, config)
    if (route === '/acme/key-change') throw new AcmeProblem('malformed', 'Key change is not supported', 501)
    throw new AcmeProblem('malformed', 'Not found', 404)
  }

  accountView(account, base) {
    return {
      status: account.status,
      contact: account.contact,
      orders: `${base}/acme/account/${account.id}/orders`,
      createdAt: account.createdAt
    }
  }

  async newAccount(ctx) {
    const { jws, base } = ctx
    if (!jws.header.jwk) throw new AcmeProblem('malformed', 'newAccount must be signed with jwk')
    const payload = jws.payload ?? {}
    const thumbprint = jwkThumbprint(jws.jwk)
    const existing = [...this.accounts.values()].find((a) => a.thumbprint === thumbprint)
    if (existing) {
      return ctx.send(200, this.accountView(existing, base), { Location: `${base}/acme/account/${existing.id}` })
    }
    if (payload.onlyReturnExisting) throw new AcmeProblem('accountDoesNotExist', 'No account for this key')
    const contact = Array.isArray(payload.contact) ? payload.contact.map(String).slice(0, 4) : []
    if (contact.some((c) => !/^mailto:[^@\s]+@[^@\s]+$/.test(c))) {
      throw new AcmeProblem('invalidContact', 'Contacts must be mailto: addresses')
    }
    const account = {
      id: id(),
      jwk: jws.jwk,
      thumbprint,
      contact,
      status: 'valid',
      createdAt: new Date().toISOString()
    }
    this.accounts.set(account.id, account)
    await this.saveAccounts()
    this.addLog('info', t('ca.acme.server.accountCreated', { id: account.id, contact: contact.join(', ') || '—' }))
    this.onStatus(this.status())
    return ctx.send(201, this.accountView(account, base), { Location: `${base}/acme/account/${account.id}` })
  }

  async accountRequest(ctx, accountId) {
    const account = this.requireAccount(ctx)
    if (account.id !== accountId) throw new AcmeProblem('unauthorized', 'Not your account', 403)
    const payload = ctx.jws.payload
    if (payload?.status === 'deactivated') {
      account.status = 'deactivated'
      await this.saveAccounts()
    } else if (Array.isArray(payload?.contact)) {
      account.contact = payload.contact.map(String).slice(0, 4)
      await this.saveAccounts()
    }
    return ctx.send(200, this.accountView(account, ctx.base), { Location: `${ctx.base}/acme/account/${account.id}` })
  }

  // --- Commandes ----------------------------------------------------------------------------------

  async newOrder(ctx, config) {
    const account = this.requireAccount(ctx)
    const list = ctx.jws.payload?.identifiers
    if (!Array.isArray(list) || !list.length || list.length > 100) {
      throw new AcmeProblem('malformed', 'identifiers: 1 to 100 entries expected')
    }
    const identifiers = list
      .map(checkIdentifier)
      .filter((v, i, all) => all.findIndex((w) => w.type === v.type && w.value === v.value) === i)
    const expires = new Date(Date.now() + ORDER_LIFETIME).toISOString()
    const auto = config.validation === 'auto'
    const order = {
      id: id(),
      accountId: account.id,
      status: auto ? 'ready' : 'pending',
      expires,
      identifiers,
      authzIds: [],
      certificateId: null,
      error: null
    }
    for (const identifier of identifiers) {
      const wildcard = identifier.type === 'dns' && identifier.value.startsWith('*.')
      const authz = {
        id: id(),
        orderId: order.id,
        identifier: wildcard ? { type: 'dns', value: identifier.value.slice(2) } : identifier,
        wildcard,
        status: auto ? 'valid' : 'pending',
        expires,
        challengeIds: []
      }
      // http-01 pour les noms et adresses IP ; dns-01 pour les noms (seul possible avec un joker).
      const types = identifier.type === 'ip' ? ['http-01'] : wildcard ? ['dns-01'] : ['http-01', 'dns-01']
      for (const type of types) {
        const challenge = {
          id: id(),
          authzId: authz.id,
          type,
          token: randomBytes(32).toString('base64url'),
          status: auto ? 'valid' : 'pending'
        }
        if (auto) challenge.validated = new Date().toISOString()
        this.challenges.set(challenge.id, challenge)
        authz.challengeIds.push(challenge.id)
      }
      this.authzs.set(authz.id, authz)
      order.authzIds.push(authz.id)
    }
    this.orders.set(order.id, order)
    this.addLog(
      'info',
      t('ca.acme.server.orderCreated', {
        id: order.id,
        names: identifiers.map((i) => i.value).join(', '),
        mode: t(`ca.acme.server.modes.${config.validation}`)
      })
    )
    this.onStatus(this.status())
    return ctx.send(201, this.orderView(order, ctx.base), { Location: `${ctx.base}/acme/order/${order.id}` })
  }

  ownedOrder(ctx, orderId) {
    const account = this.requireAccount(ctx)
    const order = this.orders.get(orderId)
    if (!order || order.accountId !== account.id) throw new AcmeProblem('malformed', 'Unknown order', 404)
    this.refreshOrder(order)
    return order
  }

  /** État d'une commande d'après ses autorisations : pending → ready (toutes valides) ou invalid. */
  refreshOrder(order) {
    if (order.status !== 'pending') return
    const authzs = order.authzIds.map((a) => this.authzs.get(a))
    if (authzs.some((a) => a.status === 'invalid')) {
      order.status = 'invalid'
      order.error = { type: 'urn:ietf:params:acme:error:unauthorized', detail: 'An authorization failed' }
    } else if (authzs.every((a) => a.status === 'valid')) order.status = 'ready'
  }

  orderView(order, base) {
    return {
      status: order.status,
      expires: order.expires,
      identifiers: order.identifiers,
      authorizations: order.authzIds.map((a) => `${base}/acme/authz/${a}`),
      finalize: `${base}/acme/order/${order.id}/finalize`,
      ...(order.certificateId ? { certificate: `${base}/acme/cert/${order.certificateId}` } : {}),
      ...(order.error ? { error: order.error } : {})
    }
  }

  ownedAuthz(ctx, authzId) {
    const account = this.requireAccount(ctx)
    const authz = this.authzs.get(authzId)
    const order = authz && this.orders.get(authz.orderId)
    if (!order || order.accountId !== account.id) throw new AcmeProblem('malformed', 'Unknown authorization', 404)
    return { authz, order, account }
  }

  authzView(authz, base) {
    return {
      status: authz.status,
      expires: authz.expires,
      identifier: authz.identifier,
      ...(authz.wildcard ? { wildcard: true } : {}),
      challenges: authz.challengeIds.map((c) => this.challengeView(this.challenges.get(c), base))
    }
  }

  challengeView(challenge, base) {
    return {
      type: challenge.type,
      url: `${base}/acme/chall/${challenge.id}`,
      status: challenge.status,
      token: challenge.token,
      ...(challenge.validated ? { validated: challenge.validated } : {}),
      ...(challenge.error ? { error: challenge.error } : {})
    }
  }

  async authzRequest(ctx, authzId) {
    const { authz, order } = this.ownedAuthz(ctx, authzId)
    if (ctx.jws.payload?.status === 'deactivated') {
      authz.status = 'deactivated'
      order.status = 'invalid'
    }
    return ctx.send(200, this.authzView(authz, ctx.base))
  }

  async challengeRequest(ctx, challengeId, config) {
    const challenge = this.challenges.get(challengeId)
    if (!challenge) throw new AcmeProblem('malformed', 'Unknown challenge', 404)
    const { authz, order, account } = this.ownedAuthz(ctx, challenge.authzId)
    // POST {} : le client est prêt ; POST-as-GET (corps vide) : simple consultation.
    if (ctx.jws.payload && challenge.status === 'pending' && authz.status === 'pending') {
      challenge.status = 'processing'
      this.validate(challenge, authz, order, account, config)
    }
    return ctx.send(200, this.challengeView(challenge, ctx.base), {
      Link: `<${ctx.base}/acme/authz/${authz.id}>;rel="up"`
    })
  }

  /** Vérifie un défi en arrière-plan, puis met à jour l'autorisation et la commande. */
  async validate(challenge, authz, order, account, config) {
    const keyAuth = keyAuthorization(challenge.token, account.jwk)
    const name = authz.identifier.value
    try {
      if (challenge.type === 'http-01') {
        const { status, body } = await this.httpFetch(name, config.http01Port, challenge.token)
        if (status !== 200) throw new Error(t('ca.acme.server.http01Status', { status }))
        if (body.trim() !== keyAuth) throw new Error(t('ca.acme.server.http01Mismatch'))
      } else {
        const records = (await this.resolveTxt(`_acme-challenge.${name}`)).map((r) => r.join(''))
        if (!records.includes(dnsTxtValue(keyAuth))) throw new Error(t('ca.acme.server.dns01Missing'))
      }
      challenge.status = 'valid'
      challenge.validated = new Date().toISOString()
      authz.status = 'valid'
      this.addLog('info', t('ca.acme.server.challengeValid', { type: challenge.type, name }))
    } catch (err) {
      challenge.status = 'invalid'
      challenge.error = { type: 'urn:ietf:params:acme:error:unauthorized', detail: err.message }
      authz.status = 'invalid'
      this.addLog('warn', t('ca.acme.server.challengeInvalid', { type: challenge.type, name, error: err.message }))
    }
    this.refreshOrder(order)
  }

  async finalize(ctx, orderId, config) {
    const order = this.ownedOrder(ctx, orderId)
    if (order.status !== 'ready') throw new AcmeProblem('orderNotReady', `Order is ${order.status}`, 403)
    let csr
    try {
      csr = new x509.Pkcs10CertificateRequest(fromB64url(ctx.jws.payload?.csr))
    } catch {
      throw new AcmeProblem('badCSR', 'Invalid CSR')
    }
    const san = csr.extensions.find((ext) => ext instanceof x509.SubjectAlternativeNameExtension)
    const requested = (san?.names.items ?? []).map((n) => `${n.type}:${String(n.value).toLowerCase()}`)
    const cn = csr.subjectName.getField('CN')[0]
    if (cn) requested.push(`${net.isIP(cn) ? 'ip' : 'dns'}:${cn.toLowerCase()}`)
    const wanted = order.identifiers.map((i) => `${i.type}:${i.value}`)
    const unexpected = [...new Set(requested)].filter((n) => !wanted.includes(n))
    if (unexpected.length) throw new AcmeProblem('badCSR', `CSR names not in the order: ${unexpected.join(', ')}`)
    // Clé de la demande : groupes recommandés seulement, sauf si le serveur accepte la compatibilité.
    if (config.recommendedKeys && publicKeyStatus(csr.publicKey.rawData) === 'legacy') {
      throw new AcmeProblem('badCSR', t('ca.acme.server.weakKey'))
    }
    order.status = 'processing'
    try {
      const serial = await this.store.signRequest(config.authorityId, {
        csr: Buffer.from(csr.rawData),
        profile: config.profile,
        validityDays: config.validityDays,
        exactNames: order.identifiers.map((i) => ({ type: i.type, value: i.value })),
        meta: { source: 'acme', acmeServer: { account: order.accountId } }
      })
      order.certificateId = serial
      order.status = 'valid'
      this.addLog(
        'info',
        t('ca.acme.server.issued', { serial, names: wanted.map((w) => w.slice(w.indexOf(':') + 1)).join(', ') })
      )
    } catch (err) {
      order.status = 'invalid'
      order.error = { type: 'urn:ietf:params:acme:error:badCSR', detail: err.message }
      throw new AcmeProblem('badCSR', err.message)
    }
    this.onStatus(this.status())
    return ctx.send(200, this.orderView(order, ctx.base), { Location: `${ctx.base}/acme/order/${order.id}` })
  }

  async certificate(ctx, serial) {
    const account = this.requireAccount(ctx)
    const info = await this.store.issuedInfo(this.config.authorityId, serial)
    if (!info || info.acmeServer?.account !== account.id) throw new AcmeProblem('malformed', 'Unknown certificate', 404)
    const { data } = await this.store.exportFile(this.config.authorityId, serial, 'chain-pem')
    return ctx.send(200, data, { 'Content-Type': 'application/pem-certificate-chain' })
  }

  /** Révocation : signée par le compte qui a commandé le certificat, ou par la clé du certificat. */
  async revoke(ctx, config) {
    let cert
    try {
      cert = new x509.X509Certificate(fromB64url(ctx.jws.payload?.certificate))
    } catch {
      throw new AcmeProblem('malformed', 'Invalid certificate')
    }
    const serial = cert.serialNumber.toLowerCase()
    const info = await this.store.issuedInfo(config.authorityId, serial)
    if (!info) throw new AcmeProblem('malformed', 'Certificate not issued by this server', 404)
    if (info.revoked) throw new AcmeProblem('alreadyRevoked', 'Certificate already revoked')
    if (ctx.jws.kid) {
      const account = this.requireAccount(ctx)
      if (info.acmeServer?.account !== account.id) throw new AcmeProblem('unauthorized', 'Not your certificate', 403)
    } else {
      const certJwk = publicJwk(
        createPublicKey({ key: Buffer.from(cert.publicKey.rawData), format: 'der', type: 'spki' })
      )
      if (jwkThumbprint(certJwk) !== jwkThumbprint(ctx.jws.jwk)) {
        throw new AcmeProblem('unauthorized', 'JWS key does not match the certificate', 403)
      }
    }
    const reasonCode = Number(ctx.jws.payload?.reason ?? 0)
    const reason = REASON_NAMES[reasonCode]
    if (!reason) throw new AcmeProblem('badRevocationReason', `Unsupported reason: ${reasonCode}`)
    await this.store.revoke(config.authorityId, serial, reason)
    this.addLog('info', t('ca.acme.server.revoked', { serial, reason }))
    return ctx.send(200, '')
  }

  /** Chaîne des autorités du certificat TLS du serveur (à fournir aux clients : REQUESTS_CA_BUNDLE). */
  trustChain() {
    return this.tlsChain ? this.tlsChain.join('\n') : null
  }
}
