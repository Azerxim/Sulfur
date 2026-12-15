import { t } from '@azerxim/sulfur-sdk'

/**
 * Paramètres IPv4 d'une carte réseau : adresses, masques, passerelle et DNS, validés avant d'être
 * appliqués (page Informations, process principal).
 */

/** Adresse IPv4 normalisée (« 192.168.000.010 » → « 192.168.0.10 »), ou null si invalide. */
export function parseIpv4(value) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(value ?? '').trim())
  if (!m) return null
  const parts = m.slice(1).map(Number)
  return parts.every((n) => n <= 255) ? parts.join('.') : null
}

const toInt = (ip) => ip.split('.').reduce((n, part) => n * 256 + Number(part), 0)
const maskInt = (prefix) => (prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0)

/** Masque en notation décimale pointée d'une longueur de préfixe (24 → 255.255.255.0). */
export function prefixToMask(prefix) {
  const n = maskInt(Number(prefix))
  return [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.')
}

/** Longueur de préfixe d'un masque (« 255.255.255.0 », « 24 » ou « /24 »), ou null si invalide. */
export function parsePrefix(value) {
  const text = String(value ?? '').trim()
  const short = /^\/?(\d{1,2})$/.exec(text)
  if (short) {
    const n = Number(short[1])
    return n >= 1 && n <= 32 ? n : null
  }
  const ip = parseIpv4(text)
  if (!ip) return null
  const n = toInt(ip)
  for (let prefix = 1; prefix <= 32; prefix++) if (maskInt(prefix) === n) return prefix
  return null
}

/** Adresse dans le sous-réseau `address`/`prefix`. */
export const sameSubnet = (address, other, prefix) =>
  (toInt(address) & maskInt(prefix)) >>> 0 === (toInt(other) & maskInt(prefix)) >>> 0

/** Adresse attribuable à une carte : ni 0.x, ni boucle locale, ni multidiffusion, ni adresse de réseau ou de diffusion. */
function usableHost(address, prefix) {
  const n = toInt(address)
  const first = n >>> 24
  if (first === 0 || first === 127 || first >= 224) return false
  if (prefix >= 31) return true
  const host = n & ~maskInt(prefix)
  return host !== 0 && host >>> 0 !== ~maskInt(prefix) >>> 0
}

/** Liste de serveurs DNS : tableau, ou texte séparé par des virgules, points-virgules ou espaces. */
const dnsList = (value) =>
  (Array.isArray(value) ? value : String(value ?? '').split(/[\s,;]+/)).map((s) => String(s).trim()).filter(Boolean)

/**
 * Paramètres validés d'une carte : { index, enabled } pour une carte à désactiver, sinon
 * { index, enabled, dhcp, addresses: [{ address, prefix }], gateway, dnsAuto, dns }. Les adresses
 * reçues sont { address, mask } (masque décimal pointé ou longueur de préfixe).
 */
export function normalizeAdapterConfig(config = {}) {
  const index = Number(config.index)
  if (!Number.isInteger(index) || index <= 0)
    throw new Error(t('info.errors.unknownAdapter', { name: config.name ?? config.index }))
  const enabled = config.enabled !== false
  if (!enabled) return { index, enabled }

  const dhcp = !!config.dhcp
  const addresses = []
  let gateway = ''
  if (!dhcp) {
    for (const item of config.addresses ?? []) {
      if (!String(item?.address ?? '').trim() && !String(item?.mask ?? '').trim()) continue
      const address = parseIpv4(item.address)
      const prefix = parsePrefix(item.mask)
      if (prefix === null) throw new Error(t('info.errors.invalidMask', { value: item.mask ?? '' }))
      if (!address || !usableHost(address, prefix))
        throw new Error(t('info.errors.invalidAddress', { value: item.address ?? '' }))
      if (addresses.some((a) => a.address === address))
        throw new Error(t('info.errors.duplicateAddress', { value: address }))
      addresses.push({ address, prefix })
    }
    if (!addresses.length) throw new Error(t('info.errors.noAddress'))
    const text = String(config.gateway ?? '').trim()
    if (text) {
      gateway = parseIpv4(text)
      if (!gateway || addresses.some((a) => a.address === gateway))
        throw new Error(t('info.errors.invalidGateway', { value: text }))
      if (!addresses.some((a) => sameSubnet(a.address, gateway, a.prefix)))
        throw new Error(t('info.errors.gatewayOutside', { value: gateway }))
    }
  }

  const dnsAuto = !!config.dnsAuto
  const dns = []
  if (!dnsAuto) {
    for (const text of dnsList(config.dns)) {
      const server = parseIpv4(text)
      if (!server) throw new Error(t('info.errors.invalidDns', { value: text }))
      if (!dns.includes(server)) dns.push(server)
    }
  }
  return { index, enabled, dhcp, addresses, gateway, dnsAuto, dns }
}
