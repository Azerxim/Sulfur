import 'reflect-metadata'
import * as x509 from '@peculiar/x509'
import { generateKeyPairSync } from 'crypto'
import https from 'https'
import path from 'path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { CertificateAuthorities } from '@modules/ca/main/store'
import { AcmeServer } from '@modules/ca/main/acme/server'
import { AcmeClient, AcmeSession } from '@modules/ca/main/acme/client'
import { AcmeProblem, b64json, jwkThumbprint, publicJwk, signJws, verifyJws } from '@modules/ca/main/acme/jws'
import { errorOf, freePort, sleep, tempDir } from './helpers'

let tmp, store, authorityId, server, client, serverPort
/** Enregistrements TXT simulés du serveur ACME (défi dns-01). */
const txtRecords = new Map()

beforeAll(async () => {
  tmp = await tempDir('ca-acme')
  store = new CertificateAuthorities(path.join(tmp.dir, 'authorities'))
  authorityId = await store.createAuthority({
    commonName: 'ACME Test CA',
    validityDays: 30,
    keyAlgorithm: 'ecdsa-p384'
  })
  server = new AcmeServer({
    store,
    dataDir: path.join(tmp.dir, 'acme-server'),
    resolveTxt: async (name) => {
      if (!txtRecords.has(name)) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' })
      return txtRecords.get(name).map((v) => [v])
    }
  })
  client = new AcmeClient({ store, dataDir: path.join(tmp.dir, 'acme-client') })
  // Même port à chaque démarrage : les comptes créés gardent l'adresse de l'annuaire.
  serverPort = await freePort()
})

afterAll(async () => {
  await server.stop()
  await tmp.cleanup()
})

afterEach(() => client.cancel())

/** Démarre le serveur (HTTPS sur 127.0.0.1) ; retourne l'adresse de l'annuaire. */
async function startServer(options = {}) {
  const status = await server.start({ authorityId, host: '127.0.0.1', port: serverPort, tls: true, ...options })
  return status.directoryUrl
}

/** Attend la fin de la commande en cours (ou l'attente des enregistrements DNS). */
async function settle(until = (s) => !s.running) {
  for (let i = 0; i < 300; i++) {
    if (until(client.status())) return client.status()
    await sleep(50)
  }
  throw new Error(`Commande bloquée : ${JSON.stringify(client.status())}`)
}

describe('JWS', () => {
  it('signe et vérifie avec chaque type de clé, et refuse une signature altérée', () => {
    const keys = [
      generateKeyPairSync('ec', { namedCurve: 'P-256' }),
      generateKeyPairSync('ec', { namedCurve: 'P-384' }),
      generateKeyPairSync('rsa', { modulusLength: 2048 }),
      generateKeyPairSync('ed25519')
    ]
    for (const { privateKey } of keys) {
      const jws = signJws(privateKey, { nonce: 'n', url: 'https://x/acme', jwk: publicJwk(privateKey) }, { a: 1 })
      const checked = verifyJws(jws, () => null)
      expect(checked.payload).toEqual({ a: 1 })
      expect(jwkThumbprint(checked.jwk)).toBe(jwkThumbprint(publicJwk(privateKey)))
      const tampered = { ...jws, payload: b64json({ a: 2 }) }
      expect(() => verifyJws(tampered, () => null)).toThrow(AcmeProblem)
    }
  })

  it('calcule l’empreinte RFC 7638 de référence', () => {
    // Exemple de la RFC 7638, §3.1.
    const jwk = {
      kty: 'RSA',
      n: '0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw',
      e: 'AQAB'
    }
    expect(jwkThumbprint(jwk)).toBe('NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs')
  })
})

describe('Client et serveur ACME', () => {
  it('obtient un certificat par un défi HTTP-01 réellement servi', async () => {
    const http01Port = await freePort()
    const directoryUrl = await startServer({ http01Port })
    const account = await client.createAccount({
      name: 'Banc',
      directoryUrl,
      email: 'pki@example.org',
      agree: true,
      trust: authorityId
    })
    expect(account.accountUrl).toMatch(/\/acme\/account\//)
    // Le même compte est retrouvé par sa clé (pas de doublon côté serveur).
    expect(server.listAccounts()).toHaveLength(1)

    await client.order({
      accountId: account.id,
      ips: '127.0.0.1',
      keyAlgorithm: 'ecdsa-p384',
      challenge: 'http-01',
      http01Port
    })
    const status = await settle()
    expect(status.error).toBeNull()
    expect(status.step).toBe('done')
    const { serial, authorityId: storedUnder } = status.result
    // Rangé sous l'autorité de Sulfur qui l'a signé, avec sa clé cette fois.
    expect(storedUnder).toBe(authorityId)
    const entry = (await store.list()).find((a) => a.id === authorityId).issued.find((i) => i.serial === serial)
    expect(entry).toMatchObject({ hasKey: true, source: 'acme', certificate: { ips: ['127.0.0.1'] } })
    expect(entry.acme).toMatchObject({ accountId: account.id, challenge: 'http-01' })

    // Révocation par ACME : la CRL de l'autorité est régénérée.
    await client.revoke(authorityId, serial, 'keyCompromise')
    const crl = new x509.X509Crl((await store.exportFile(authorityId, null, 'crl-pem')).data)
    expect(crl.entries.map((e) => e.serialNumber.toLowerCase())).toContain(serial)
    expect(await errorOf(client.revoke(authorityId, serial))).toMatch(/alreadyRevoked/)
  })

  it('obtient un certificat joker par un défi DNS-01', async () => {
    await startServer()
    const [account] = await client.listAccounts()
    await client.order({
      accountId: account.id,
      dns: '*.plc.example, plc.example',
      keyAlgorithm: 'rsa-3072',
      challenge: 'dns-01'
    })
    const waiting = await settle((s) => s.step === 'dns01')
    expect(waiting.dnsRecords.map((r) => r.name).sort()).toEqual([
      '_acme-challenge.plc.example',
      '_acme-challenge.plc.example'
    ])
    txtRecords.set(
      '_acme-challenge.plc.example',
      waiting.dnsRecords.map((r) => r.value)
    )
    client.continueDns()
    const done = await settle()
    expect(done.error).toBeNull()
    const entry = (await store.list())
      .find((a) => a.id === authorityId)
      .issued.find((i) => i.serial === done.result.serial)
    expect(entry.certificate.dns.sort()).toEqual(['*.plc.example', 'plc.example'])
    expect(entry.certificate.key).toBe('RSA 3072')
  })

  it('accepte sans défi en mode automatique, et refuse un défi faux', async () => {
    await startServer({ validation: 'auto' })
    const [account] = await client.listAccounts()
    // Clé P-256 (Compatibilité) : refusée tant que le serveur n'accepte que les clés recommandées.
    await client.order({
      accountId: account.id,
      dns: 'weak.example',
      keyAlgorithm: 'ecdsa-p256',
      challenge: 'http-01',
      http01Port: 1
    })
    expect((await settle()).error).toMatch(/recommended keys/)
    await startServer({ validation: 'auto', recommendedKeys: false })
    await client.order({
      accountId: account.id,
      dns: 'auto.example',
      keyAlgorithm: 'ecdsa-p256',
      challenge: 'http-01',
      http01Port: 1
    })
    expect((await settle()).error).toBeNull()

    // Défis vérifiés : un enregistrement TXT faux fait échouer la commande.
    await startServer({ validation: 'challenges' })
    await client.order({ accountId: account.id, dns: 'wrong.example', keyAlgorithm: 'ecdsa-p384', challenge: 'dns-01' })
    await settle((s) => s.step === 'dns01')
    txtRecords.set('_acme-challenge.wrong.example', ['valeur-fausse'])
    client.continueDns()
    const failed = await settle()
    expect(failed.step).toBe('failed')
    expect(failed.error).toMatch(/wrong\.example/)
  })

  it('refuse un jeton rejoué et une requête non signée par un compte', async () => {
    const directoryUrl = await startServer()
    const trust = (await store.chain(authorityId)).join('\n')
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const session = new AcmeSession({
      directoryUrl,
      keyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }),
      trust
    })
    const directory = await session.init()
    // Requête signée par une clé inconnue (kid absent) : refusée.
    session.accountUrl = `${directory.newAccount.replace('new-account', 'account')}/inconnu`
    expect(
      await errorOf(session.post(directory.newOrder, { identifiers: [{ type: 'dns', value: 'x.example' }] }))
    ).toMatch(/accountDoesNotExist/)
    // Même jeton utilisé deux fois : le second envoi est refusé (badNonce).
    const nonce = await session.freshNonce()
    const send = () =>
      new Promise((resolve, reject) => {
        const body = JSON.stringify(
          signJws(privateKey, { nonce, url: directory.newAccount, jwk: publicJwk(privateKey) }, {})
        )
        const req = https.request(
          directory.newAccount,
          { method: 'POST', ca: trust, headers: { 'Content-Type': 'application/jose+json' } },
          (res) => {
            let text = ''
            res.on('data', (c) => (text += c))
            res.on('end', () => resolve({ status: res.statusCode, text }))
          }
        )
        req.on('error', reject)
        req.end(body)
      })
    expect((await send()).status).toBe(201)
    const replay = await send()
    expect(replay.status).toBe(400)
    expect(replay.text).toMatch(/badNonce/)
  })

  it('refuse les réglages invalides du serveur et une commande sans identifiant', async () => {
    expect(await errorOf(server.start({ authorityId: 'absente' }))).toMatch(/authority/)
    const [account] = await client.listAccounts()
    expect(await errorOf(client.order({ accountId: account.id, dns: '', ips: '' }))).toMatch(/at least one/)
    expect(
      await errorOf(
        client.order({ accountId: account.id, ips: '10.0.0.1', challenge: 'dns-01', keyAlgorithm: 'ecdsa-p384' })
      )
    ).toMatch(/DNS-01/)
  })
})
