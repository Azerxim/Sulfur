import { EventEmitter } from 'events'
import { PassThrough } from 'stream'
import { describe, expect, it } from 'vitest'
import { normalizeAdapterConfig, parseIpv4, parsePrefix, prefixToMask, sameSubnet } from '@shared/network'
import { LIST_SCRIPT, applyScript, configureAdapter, listAdapters, runPowerShell } from '../src/main/network-adapters'
import { errorOf } from './helpers'

describe('Paramètres IPv4 des cartes réseau', () => {
  it('lit les adresses, les masques et les sous-réseaux', () => {
    expect(parseIpv4(' 192.168.000.010 ')).toBe('192.168.0.10')
    expect(parseIpv4('256.1.1.1')).toBeNull()
    expect(parseIpv4('10.0.0')).toBeNull()
    expect(parsePrefix('255.255.255.0')).toBe(24)
    expect(parsePrefix('/16')).toBe(16)
    expect(parsePrefix('255.0.255.0')).toBeNull()
    expect(parsePrefix('33')).toBeNull()
    expect(prefixToMask(24)).toBe('255.255.255.0')
    expect(prefixToMask(32)).toBe('255.255.255.255')
    expect(prefixToMask(1)).toBe('128.0.0.0')
    expect(sameSubnet('192.168.0.10', '192.168.0.1', 24)).toBe(true)
    expect(sameSubnet('192.168.0.10', '192.168.1.1', 24)).toBe(false)
  })

  it('valide une configuration fixe à plusieurs adresses, ou DHCP, ou une carte à désactiver', () => {
    expect(
      normalizeAdapterConfig({
        index: 12,
        dhcp: false,
        addresses: [
          { address: '192.168.0.10', mask: '255.255.255.0' },
          { address: '', mask: '' },
          { address: '10.1.0.5', mask: '/16' }
        ],
        gateway: '192.168.0.1',
        dnsAuto: false,
        dns: '8.8.8.8; 1.1.1.1, 8.8.8.8'
      })
    ).toEqual({
      index: 12,
      enabled: true,
      dhcp: false,
      addresses: [
        { address: '192.168.0.10', prefix: 24 },
        { address: '10.1.0.5', prefix: 16 }
      ],
      gateway: '192.168.0.1',
      dnsAuto: false,
      dns: ['8.8.8.8', '1.1.1.1']
    })
    expect(normalizeAdapterConfig({ index: 3, dhcp: true, dnsAuto: true, addresses: [{ address: 'x' }] })).toEqual({
      index: 3,
      enabled: true,
      dhcp: true,
      addresses: [],
      gateway: '',
      dnsAuto: true,
      dns: []
    })
    expect(normalizeAdapterConfig({ index: 3, enabled: false, dhcp: false })).toEqual({ index: 3, enabled: false })
  })

  it('refuse les adresses, masques, passerelles et DNS invalides', async () => {
    const fixed = (patch) => () =>
      normalizeAdapterConfig({ index: 1, addresses: [{ address: '192.168.0.10', mask: '24' }], ...patch })
    expect(await errorOf(() => normalizeAdapterConfig({ index: 0 }))).toMatch(/adapter/)
    expect(await errorOf(fixed({ addresses: [] }))).toMatch(/at least one/)
    expect(await errorOf(fixed({ addresses: [{ address: '192.168.0.10', mask: '255.0.255.0' }] }))).toMatch(/mask/)
    expect(await errorOf(fixed({ addresses: [{ address: '192.168.0.0', mask: '24' }] }))).toMatch(/192\.168\.0\.0/)
    expect(await errorOf(fixed({ addresses: [{ address: '192.168.0.255', mask: '24' }] }))).toMatch(/192\.168\.0\.255/)
    expect(await errorOf(fixed({ addresses: [{ address: '127.0.0.1', mask: '8' }] }))).toMatch(/127/)
    expect(
      await errorOf(
        fixed({
          addresses: [
            { address: '192.168.0.10', mask: '24' },
            { address: '192.168.0.10', mask: '16' }
          ]
        })
      )
    ).toMatch(/Duplicate/)
    expect(await errorOf(fixed({ gateway: '10.0.0.1' }))).toMatch(/subnet/)
    expect(await errorOf(fixed({ gateway: '192.168.0.10' }))).toMatch(/gateway/)
    expect(await errorOf(fixed({ dns: '8.8.8' }))).toMatch(/DNS/)
    // /31 et /32 : toutes les adresses sont attribuables.
    expect(fixed({ addresses: [{ address: '10.0.0.0', mask: '31' }] })().addresses).toHaveLength(1)
  })
})

describe('Script PowerShell des cartes réseau', () => {
  it('écrit une configuration fixe, DHCP ou la désactivation', () => {
    const fixed = applyScript(
      normalizeAdapterConfig({
        index: 12,
        addresses: [
          { address: '192.168.0.10', mask: '24' },
          { address: '10.1.0.5', mask: '16' }
        ],
        gateway: '192.168.0.1',
        dns: '8.8.8.8'
      })
    )
    expect(fixed).toContain('$i = 12')
    expect(fixed).toContain('-Dhcp Disabled')
    expect(fixed).toContain("@{ a = '192.168.0.10'; p = 24 }, @{ a = '10.1.0.5'; p = 16 }")
    expect(fixed).toContain("$gw = '192.168.0.1'")
    expect(fixed).toContain("-ServerAddresses @('8.8.8.8')")
    expect(fixed).not.toContain('Disable-NetAdapter')

    const dhcp = applyScript(normalizeAdapterConfig({ index: 4, dhcp: true, dnsAuto: true }))
    expect(dhcp).toContain('-Dhcp Enabled')
    expect(dhcp).toContain('-ResetServerAddresses')
    expect(dhcp).not.toContain('New-NetIPAddress')

    const off = applyScript(normalizeAdapterConfig({ index: 4, enabled: false }))
    expect(off).toContain('Disable-NetAdapter')
    expect(off).not.toContain('Set-NetIPInterface')
  })

  /** Processus PowerShell factice qui écrit `output` puis se termine. */
  const fakeSpawn =
    (output, calls = []) =>
    (command, args) => {
      calls.push({ command, args })
      const child = new EventEmitter()
      child.stdout = new PassThrough()
      child.stderr = new PassThrough()
      child.kill = () => {}
      setImmediate(() => {
        child.stdout.end(output)
        child.stderr.end()
        child.emit('close', 0)
      })
      return child
    }

  it('lance le script encodé et lit la dernière ligne JSON', async () => {
    const calls = []
    const result = await runPowerShell('Write-Output 1', {
      spawn: fakeSpawn('WARNING: x\r\n{"ok":true}\r\n', calls),
      command: 'powershell'
    })
    expect(result).toEqual({ ok: true })
    const encoded = calls[0].args[calls[0].args.indexOf('-EncodedCommand') + 1]
    expect(Buffer.from(encoded, 'base64').toString('utf16le')).toBe('Write-Output 1')
    expect(await errorOf(runPowerShell('x', { spawn: fakeSpawn('oops'), command: 'p' }))).toMatch(/oops/)
  })

  it('liste les cartes, refuse sans droits administrateur et hors Windows', async () => {
    expect(await listAdapters({ platform: 'linux' })).toEqual({ supported: false, elevated: false, adapters: [] })
    // PowerShell 5.1 : un tableau d'un élément devient l'élément seul.
    const run = async (script) =>
      script === LIST_SCRIPT
        ? {
            elevated: false,
            adapters: {
              index: 12,
              name: 'Ethernet',
              addresses: { address: '192.168.0.10', prefix: 24, origin: 'Manual' },
              gateways: '192.168.0.1',
              dnsServers: null
            }
          }
        : { ok: false, code: 'notElevated' }
    const list = await listAdapters({ platform: 'win32', run })
    expect(list.adapters[0]).toMatchObject({
      addresses: [{ address: '192.168.0.10', prefix: 24, origin: 'Manual' }],
      gateways: ['192.168.0.1'],
      dnsServers: []
    })
    const config = { index: 12, dhcp: true, dnsAuto: true }
    expect(await errorOf(configureAdapter(config, { platform: 'win32', run }))).toMatch(/administrator/)
    expect(await errorOf(configureAdapter(config, { platform: 'linux', run }))).toMatch(/Windows/)
    const refused = async (script) => (script.includes('$i = 12') ? { ok: false, error: 'Access denied' } : {})
    expect(await errorOf(configureAdapter(config, { platform: 'win32', run: refused }))).toMatch(/Access denied/)
  })
})
