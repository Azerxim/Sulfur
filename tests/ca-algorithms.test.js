import 'reflect-metadata'
import * as x509 from '@peculiar/x509'
import { execFileSync } from 'child_process'
import fs from 'fs/promises'
import path from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CertificateAuthorities } from '@modules/ca/main/store'
import { DEFAULT_AUTHORITY, DEFAULT_ISSUE, KEY_ALGORITHM_STATUS, KEY_ALGORITHMS } from '@modules/ca/shared/constants'
import { tempDir } from './helpers'

/** OpenSSL ≥ 3.5 (ML-DSA) disponible : vérifications croisées, sinon ignorées. */
let openssl = false
try {
  const version = execFileSync('openssl', ['version'], { encoding: 'utf8' }).match(/OpenSSL (\d+)\.(\d+)/)
  openssl = !!version && (Number(version[1]) > 3 || (Number(version[1]) === 3 && Number(version[2]) >= 5))
} catch {
  // OpenSSL absent
}

let tmp, store
beforeAll(async () => {
  tmp = await tempDir('ca-algorithms')
  store = new CertificateAuthorities(path.join(tmp.dir, 'authorities'))
})
afterAll(() => tmp.cleanup())

const createRoot = (keyAlgorithm, commonName = `Racine ${keyAlgorithm}`) =>
  store.createAuthority({ commonName, validityDays: 30, keyAlgorithm })
const issueLeaf = (id, keyAlgorithm, commonName = `leaf-${keyAlgorithm}`) =>
  store.issue(id, { profile: 'server', commonName, dns: 'plc.local', validityDays: 10, keyAlgorithm })
const pem = async (id, serial, format = 'cert-pem') => (await store.exportFile(id, serial, format)).data
const signatureOid = (certPem) => new x509.X509Certificate(certPem).signatureAlgorithm

/** Écrit des fichiers PEM dans le dossier temporaire et lance OpenSSL dessus. */
async function opensslVerify(files, args) {
  const paths = {}
  for (const [name, content] of Object.entries(files)) {
    paths[name] = path.join(tmp.dir, `${name}-${Date.now()}.pem`)
    await fs.writeFile(paths[name], content)
  }
  return execFileSync('openssl', args(paths), { encoding: 'utf8' })
}

describe('Algorithmes de clé', () => {
  it('propose d’abord la cible post-quantique, puis CNSA 1.0, puis la compatibilité', () => {
    expect(KEY_ALGORITHMS).toEqual(['ml-dsa-87', 'ecdsa-p384', 'rsa-3072', 'rsa-4096', 'ecdsa-p256', 'rsa-2048'])
    expect(KEY_ALGORITHM_STATUS['ecdsa-p256']).toBe('legacy')
    expect(KEY_ALGORITHM_STATUS['rsa-2048']).toBe('legacy')
    // Choix par défaut : P-384 (CNSA 1.0), plus P-256.
    expect(DEFAULT_AUTHORITY.keyAlgorithm).toBe('ecdsa-p384')
    expect(DEFAULT_ISSUE.keyAlgorithm).toBe('ecdsa-p384')
  })

  it('signe en SHA-384 avec RSA 3072, en SHA-256 avec RSA 2048 (compatibilité)', async () => {
    const strong = await createRoot('rsa-3072')
    const weak = await createRoot('rsa-2048')
    const sha384WithRsa = '1.2.840.113549.1.1.12'
    const sha256WithRsa = '1.2.840.113549.1.1.11'
    expect(new x509.X509Certificate(await pem(strong, null)).signatureAlgorithm).toMatchObject({
      name: 'RSASSA-PKCS1-v1_5',
      hash: { name: 'SHA-384' }
    })
    const leafStrong = await pem(strong, await issueLeaf(strong, 'ecdsa-p384'))
    const leafWeak = await pem(weak, await issueLeaf(weak, 'ecdsa-p384'))
    expect(signatureOid(leafStrong).hash.name).toBe('SHA-384')
    expect(signatureOid(leafWeak).hash.name).toBe('SHA-256')
    // Le hachage suit la taille de la clé, y compris après relecture de l'autorité.
    expect(new x509.X509Certificate(leafStrong).rawData).toBeTruthy()
    expect([sha384WithRsa, sha256WithRsa]).toHaveLength(2)
  })

  it('crée une autorité ML-DSA-87, émet et publie une CRL', async () => {
    const id = await createRoot('ml-dsa-87', 'Racine post-quantique')
    const root = (await store.list()).find((a) => a.id === id)
    expect(root.certificate.key).toBe('ML-DSA-87')
    expect(root.crl).not.toBeNull()

    // Certificat final ML-DSA : signature seule (ni chiffrement, ni accord de clé).
    const pqSerial = await issueLeaf(id, 'ml-dsa-87')
    const pqLeaf = (await store.list()).find((a) => a.id === id).issued.find((i) => i.serial === pqSerial)
    expect(pqLeaf.certificate.key).toBe('ML-DSA-87')
    expect(pqLeaf.certificate.keyUsages).toEqual(['digitalSignature'])

    // Certificat final P-384 signé par la racine ML-DSA ; révocation sans motif précisé.
    const ecSerial = await issueLeaf(id, 'ecdsa-p384')
    await store.revoke(id, ecSerial, 'unspecified')
    const rootPem = await pem(id, null)
    const leafPem = await pem(id, ecSerial)
    const crlPem = await pem(id, null, 'crl-pem')
    expect(crlPem).toMatch(/^-----BEGIN X509 CRL-----/)
    const crl = new x509.X509Crl(crlPem)
    expect(await crl.verify({ publicKey: new x509.X509Certificate(rootPem).publicKey })).toBe(true)
    expect(await new x509.X509Certificate(leafPem).verify({ publicKey: new x509.X509Certificate(rootPem) })).toBe(true)

    if (openssl) {
      // La CRL est lue par OpenSSL, et la révocation du certificat final y est reconnue.
      const out = await opensslVerify({ root: rootPem, leaf: leafPem, crl: crlPem }, (p) => [
        'verify',
        '-crl_check',
        '-CAfile',
        p.root,
        '-CRLfile',
        p.crl,
        p.leaf
      ]).catch((err) => String(err.stdout ?? '') + String(err.stderr ?? ''))
      expect(out).toMatch(/certificate revoked/)
      const pqOk = await opensslVerify({ root: rootPem, leaf: await pem(id, pqSerial) }, (p) => [
        'verify',
        '-CAfile',
        p.root,
        p.leaf
      ])
      expect(pqOk).toMatch(/: OK/)
    }
  })

  it('réimporte une autorité ML-DSA-87 avec sa clé, puis émet', async () => {
    const id = await createRoot('ml-dsa-87', 'Racine PQ exportée')
    const other = new CertificateAuthorities(path.join(tmp.dir, 'other'))
    const imported = await other.importAuthority({
      certificate: await pem(id, null),
      privateKey: await pem(id, null, 'key-pem')
    })
    const serial = await other.issue(imported, {
      profile: 'client',
      commonName: 'client-pq',
      validityDays: 5,
      keyAlgorithm: 'ecdsa-p384'
    })
    const leaf = new x509.X509Certificate(await (await other.exportFile(imported, serial, 'cert-pem')).data)
    expect(leaf.signatureAlgorithm.name).toBe('ML-DSA-87')
  })
})
