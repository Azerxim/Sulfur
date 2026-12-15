import 'reflect-metadata'
import * as x509 from '@peculiar/x509'
import fs from 'fs/promises'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CertificateAuthorities } from '@modules/ca/main/store'
import { createPkcs12, readPkcs12 } from '@modules/ca/main/pkcs12'
import { decryptBlock, expandKey } from '@modules/ca/main/rc2'
import { errorOf, tempDir } from './helpers'

/**
 * Fichiers de test générés par OpenSSL 3.5 (racine RSA « Test Root CA », intermédiaire « Test
 * Intermediate CA » qu'elle a signée, racine EC « Test EC Root », certificat final « leaf ») :
 *  - modern.p12 : intermédiaire + clé + racine, PBES2 AES-256-CBC, MAC SHA-256, mot de passe « sulfur »
 *  - legacy.p12 : idem avec -legacy : certificats en RC2-40, clé en 3DES, MAC SHA-1
 *  - des.p12    : racine EC + clé, 3DES partout, MAC SHA-1
 *  - plain.p12  : racine RSA + clé sans chiffrement (keyBag), mot de passe vide
 *  - leaf.p12   : certificat final (pas une autorité)
 */
const FIXTURES = path.join(__dirname, 'fixtures', 'ca')
const fixture = (name) => fs.readFile(path.join(FIXTURES, name))
const base64 = async (name) => (await fixture(name)).toString('base64')

/**
 * Clé privée de l'intermédiaire, tirée de modern.p12 (chiffrée, mot de passe de test « sulfur ») :
 * aucune clé privée en clair parmi les fichiers de test.
 */
const intermediateKey = async () =>
  x509.PemConverter.encode(readPkcs12(await fixture('modern.p12'), 'sulfur').keys[0].der, 'PRIVATE KEY')

let tmp, store
beforeEach(async () => {
  tmp = await tempDir('ca-import')
  store = new CertificateAuthorities(tmp.dir)
})
afterEach(() => tmp.cleanup())

const byName = async (name) => (await store.list()).find((a) => a.certificate.commonName === name)

describe('RC2 (RFC 2268)', () => {
  it('déchiffre les vecteurs de test de la RFC', () => {
    const vectors = [
      ['0000000000000000', 63, '0000000000000000', 'ebb773f993278eff'],
      ['ffffffffffffffff', 64, 'ffffffffffffffff', '278b27e42e2f0d49'],
      ['3000000000000000', 64, '1000000000000001', '30649edf9be7d2c2'],
      ['88', 64, '0000000000000000', '61a8a244adacccf0'],
      ['88bca90e90875a', 64, '0000000000000000', '6ccf4308974c267f'],
      ['88bca90e90875a7f0f79c384627bafb2', 64, '0000000000000000', '1a807d272bbe5db1'],
      ['88bca90e90875a7f0f79c384627bafb2', 128, '0000000000000000', '2269552ab0f85ca6']
    ]
    for (const [key, bits, plain, cipher] of vectors) {
      const block = decryptBlock(expandKey(Buffer.from(key, 'hex'), bits), Buffer.from(cipher, 'hex'))
      expect(block.toString('hex'), `${key}/${bits}`).toBe(plain)
    }
  })
})

describe('Lecture PKCS#12', () => {
  it('lit les formats actuels et anciens', async () => {
    for (const name of ['modern.p12', 'legacy.p12']) {
      const content = readPkcs12(await fixture(name), 'sulfur')
      expect(content.keys, name).toHaveLength(1)
      expect(content.certificates, name).toHaveLength(2)
      // Clé et certificat reliés par leur identifiant local.
      expect(
        content.certificates.some((c) => c.localKeyId === content.keys[0].localKeyId),
        name
      ).toBe(true)
    }
    expect(readPkcs12(await fixture('des.p12'), 'sulfur')).toMatchObject({ keys: [{}], certificates: [{}] })
    expect(readPkcs12(await fixture('plain.p12'), '')).toMatchObject({ keys: [{}], certificates: [{}] })
  })

  it('relit les fichiers écrits par Sulfur', async () => {
    const certificate = await fs.readFile(path.join(FIXTURES, 'inter.crt'), 'utf8')
    const der = Buffer.from(certificate.replace(/-----[^-]+-----|\s+/g, ''), 'base64')
    const privateKey = await intermediateKey()
    const p12 = createPkcs12({ certificate: der, privateKey, password: 'été 2026', friendlyName: 'Intermédiaire' })
    const content = readPkcs12(p12, 'été 2026')
    expect(content.certificates).toEqual([expect.objectContaining({ der, friendlyName: 'Intermédiaire' })])
    expect(content.keys).toHaveLength(1)
  })

  it('signale un mot de passe faux et un fichier illisible', async () => {
    expect(await errorOf(async () => readPkcs12(await fixture('modern.p12'), 'faux'))).toBe(
      'Wrong PKCS#12 file password'
    )
    expect(await errorOf(async () => readPkcs12(await fixture('legacy.p12'), ''))).toBe('Wrong PKCS#12 file password')
    expect(await errorOf(async () => readPkcs12(Buffer.from('pas un fichier'), ''))).toBe(
      'Unreadable or damaged PKCS#12 file'
    )
    const truncated = (await fixture('modern.p12')).subarray(0, 500)
    expect(await errorOf(async () => readPkcs12(truncated, 'sulfur'))).toBe('Unreadable or damaged PKCS#12 file')
  })
})

describe('Import PKCS#12', () => {
  it('importe l’autorité de la clé et sa chaîne, rattachées entre elles', async () => {
    const { id, chain } = await store.importPkcs12({ data: await base64('modern.p12'), password: 'sulfur' })
    expect(chain).toBe(1)
    const intermediate = await byName('Test Intermediate CA')
    const root = await byName('Test Root CA')
    expect(intermediate).toMatchObject({ id, hasKey: true, imported: true, parentId: root.id })
    expect(root).toMatchObject({ hasKey: false, parentId: null })
    // L'intermédiaire émet ; la chaîne exportée remonte jusqu'à la racine.
    const serial = await store.issue(id, {
      profile: 'server',
      commonName: 'plc.local',
      dns: 'plc.local',
      ips: '',
      uris: '',
      validityDays: 30,
      keyAlgorithm: 'ecdsa-p256'
    })
    const chainPem = (await store.exportFile(id, serial, 'chain-pem')).data
    expect(chainPem.match(/BEGIN CERTIFICATE/g)).toHaveLength(3)
  })

  it('importe les anciens formats et une clé EC', async () => {
    const legacy = await store.importPkcs12({ data: await base64('legacy.p12'), password: 'sulfur', chain: false })
    expect((await store.list()).map((a) => a.id)).toEqual([legacy.id])
    const ec = await store.importPkcs12({ data: await base64('des.p12'), password: 'sulfur' })
    expect(await byName('Test EC Root')).toMatchObject({ id: ec.id, hasKey: true })
  })

  it('refuse un certificat final sans son autorité et un mot de passe faux', async () => {
    expect(await errorOf(store.importPkcs12({ data: await base64('leaf.p12'), password: 'sulfur' }))).toMatch(
      /issuing authority .*Test Root CA.* is missing/
    )
    expect(await errorOf(store.importPkcs12({ data: await base64('modern.p12'), password: 'x' }))).toBe(
      'Wrong PKCS#12 file password'
    )
    expect(await store.list()).toEqual([])
  })
})

describe('Import d’un certificat déjà signé', () => {
  const leafParams = { profile: 'server', commonName: 'hmi.local', dns: 'hmi.local', validityDays: 30 }

  it('range un certificat final PKCS#12 sous son autorité, avec sa clé', async () => {
    const rootId = await store.importAuthority({
      certificate: await fs.readFile(path.join(FIXTURES, 'root.crt'), 'utf8')
    })
    const result = await store.importPkcs12({ data: await base64('leaf.p12'), password: 'sulfur' })
    expect(result).toMatchObject({ id: rootId, chain: 0 })
    const [entry] = (await byName('Test Root CA')).issued
    expect(entry).toMatchObject({ serial: result.serial, hasKey: true, source: 'import' })
    expect(entry.certificate.commonName).toBe('leaf')
    // Certificat et clé réexportables ensemble.
    const p12 = await store.exportFile(rootId, result.serial, 'p12', { password: 'x' })
    expect(readPkcs12(p12.data, 'x').keys).toHaveLength(1)
    expect(await errorOf(store.importPkcs12({ data: await base64('leaf.p12'), password: 'sulfur' }))).toMatch(
      /already present/
    )
  })

  it('importe un certificat PEM sans clé, puis lui ajoute sa clé', async () => {
    const id = await store.createAuthority({ commonName: 'Atelier', validityDays: 365, keyAlgorithm: 'ecdsa-p256' })
    const { certPem, keyPem } = await store.ephemeralCertificate(id, { ...leafParams, keyAlgorithm: 'ecdsa-p256' })
    expect(await store.importAuthority({ certificate: certPem })).toBe(id)
    let [entry] = (await store.list())[0].issued
    expect(entry).toMatchObject({ hasKey: false, source: 'import', profile: 'server' })
    expect(await errorOf(store.importAuthority({ certificate: certPem }))).toMatch(/already present/)

    expect(await store.importAuthority({ certificate: certPem, privateKey: keyPem })).toBe(id)
    ;[entry] = (await store.list())[0].issued
    expect(entry).toMatchObject({ hasKey: true, source: 'import' })
    // Révocable : il figure dans la CRL de l'autorité.
    await store.revoke(id, entry.serial, 'superseded')
    expect((await store.writeCrl(id)).entries.map((e) => e.serialNumber.toLowerCase())).toEqual([entry.serial])
  })

  it('importe la chaîne jointe au certificat et refuse une autorité homonyme', async () => {
    const id = await store.createAuthority({ commonName: 'Atelier', validityDays: 365, keyAlgorithm: 'ecdsa-p256' })
    const { certPem, chain } = await store.ephemeralCertificate(id, { ...leafParams, keyAlgorithm: 'ecdsa-p256' })

    // Autre poste : autorité absente, jointe au certificat.
    const otherTmp = await tempDir('ca-import-other')
    try {
      const other = new CertificateAuthorities(otherTmp.dir)
      const otherId = await other.importAuthority({ certificate: [certPem, ...chain].join('\n') })
      const [authority] = await other.list()
      expect(authority).toMatchObject({ id: otherId, hasKey: false, imported: true })
      expect(authority.issued).toHaveLength(1)

      // Autorité de même nom mais d'une autre clé : la signature ne correspond pas.
      const thirdTmp = await tempDir('ca-import-third')
      try {
        const third = new CertificateAuthorities(thirdTmp.dir)
        await third.createAuthority({ commonName: 'Atelier', validityDays: 365, keyAlgorithm: 'ecdsa-p256' })
        expect(await errorOf(third.importAuthority({ certificate: certPem }))).toMatch(/is missing/)
      } finally {
        await thirdTmp.cleanup()
      }
    } finally {
      await otherTmp.cleanup()
    }
  })

  it('refuse une clé qui ne correspond pas', async () => {
    const id = await store.createAuthority({ commonName: 'Atelier', validityDays: 365, keyAlgorithm: 'ecdsa-p256' })
    const a = await store.ephemeralCertificate(id, { ...leafParams, keyAlgorithm: 'ecdsa-p256' })
    const b = await store.ephemeralCertificate(id, { ...leafParams, keyAlgorithm: 'ecdsa-p256' })
    expect(await errorOf(store.importAuthority({ certificate: a.certPem, privateKey: b.keyPem }))).toMatch(
      /does not match/
    )
  })
})

describe('Autorité sans clé privée', () => {
  it('importe un certificat seul, en lecture seule', async () => {
    const certificate = await fs.readFile(path.join(FIXTURES, 'root.crt'), 'utf8')
    const id = await store.importAuthority({ certificate, privateKey: '' })
    expect(await byName('Test Root CA')).toMatchObject({ id, hasKey: false, crl: null, issued: [] })

    // Export du certificat possible ; clé, CRL et émission impossibles.
    expect((await store.exportFile(id, null, 'cert-pem')).data).toMatch(/BEGIN CERTIFICATE/)
    expect(await errorOf(store.exportFile(id, null, 'key-pem'))).toMatch(/private key/)
    expect(await errorOf(store.exportFile(id, null, 'crl-pem'))).toMatch(/without its private key/)
    expect(await errorOf(store.writeCrl(id))).toMatch(/without its private key/)
    expect(
      await errorOf(
        store.issue(id, { profile: 'server', commonName: 'x', validityDays: 1, keyAlgorithm: 'ecdsa-p256' })
      )
    ).toMatch(/without its private key/)
    expect(await errorOf(store.importAuthority({ certificate }))).toMatch(/already present/)
  })

  it('rattache une intermédiaire importée avant sa racine, et rend la clé à une autorité qui l’attendait', async () => {
    const root = await fs.readFile(path.join(FIXTURES, 'root.crt'), 'utf8')
    const inter = await fs.readFile(path.join(FIXTURES, 'inter.crt'), 'utf8')
    const interId = await store.importAuthority({ certificate: inter })
    expect((await byName('Test Intermediate CA')).parentId).toBeNull()
    const rootId = await store.importAuthority({ certificate: root })
    expect((await byName('Test Intermediate CA')).parentId).toBe(rootId)

    // Clé de l'intermédiaire fournie ensuite : même autorité, désormais active.
    const privateKey = await intermediateKey()
    expect(await store.importAuthority({ certificate: inter, privateKey })).toBe(interId)
    expect(await byName('Test Intermediate CA')).toMatchObject({ id: interId, hasKey: true, parentId: rootId })
    expect((await byName('Test Intermediate CA')).crl).not.toBeNull()
  })
})
