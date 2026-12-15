import { intToIp, ipToInt, isIPv4, isPrivateSubnet, netmaskOf, subnetOf } from '@azerxim/sulfur-sdk'

/**
 * Plages d'adresses particulières (de la plus précise à la plus large) : type affiché par le
 * calculateur de sous-réseau. Le type est celui de la plage qui contient tout le sous-réseau.
 */
const RANGES = [
  ['255.255.255.255', 32, 'broadcast'],
  ['0.0.0.0', 8, 'thisNetwork'],
  ['10.0.0.0', 8, 'private'],
  ['100.64.0.0', 10, 'shared'],
  ['127.0.0.0', 8, 'loopback'],
  ['169.254.0.0', 16, 'linkLocal'],
  ['172.16.0.0', 12, 'private'],
  ['192.0.2.0', 24, 'documentation'],
  ['192.168.0.0', 16, 'private'],
  ['198.18.0.0', 15, 'benchmark'],
  ['198.51.100.0', 24, 'documentation'],
  ['203.0.113.0', 24, 'documentation'],
  ['224.0.0.0', 4, 'multicast'],
  ['240.0.0.0', 4, 'reserved']
].map(([address, prefix, type]) => ({ first: ipToInt(address), size: 2 ** (32 - prefix), type }))

/** Type d'un sous-réseau : privé, bouclage, multidiffusion… ou public. */
function typeOf(network, broadcast) {
  const range = RANGES.find((r) => network >= r.first && broadcast < r.first + r.size)
  if (range) return range.type
  // Sous-réseau à cheval sur une plage particulière (ex. 0.0.0.0/0) : mixte.
  return RANGES.some((r) => network < r.first + r.size && broadcast >= r.first) ? 'mixed' : 'public'
}

/** Classe historique (avant CIDR) d'après le premier octet. */
function classOf(address) {
  const first = Number(address.split('.')[0])
  return first < 128 ? 'A' : first < 192 ? 'B' : first < 224 ? 'C' : first < 240 ? 'D' : 'E'
}

/** Adresse en binaire, par octets séparés par des points. */
export const toBinary = (n) => n.toString(2).padStart(32, '0').match(/.{8}/g).join('.')

/**
 * Calcul d'un sous-réseau IPv4 à partir d'une adresse et d'un préfixe (0 à 32) :
 * réseau, diffusion, masque et masque générique, plage d'hôtes, nombres d'adresses et d'hôtes,
 * type et classe, écritures binaires. Les /31 (liaisons point à point, RFC 3021) et /32 n'ont ni
 * adresse de réseau ni de diffusion réservées. Retourne null si l'adresse ou le préfixe sont
 * invalides.
 */
export function calculateSubnet(address, prefix) {
  const text = String(address ?? '').trim()
  if (!isIPv4(text) || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) return null
  const netmask = netmaskOf(prefix)
  const subnet = subnetOf(text, netmask)
  const total = subnet.broadcast - subnet.network + 1
  const [first, last] = prefix >= 31 ? [subnet.network, subnet.broadcast] : [subnet.network + 1, subnet.broadcast - 1]
  const mask = ipToInt(netmask)
  return {
    address: text,
    prefix,
    cidr: subnet.cidr,
    netmask,
    wildcard: intToIp(2 ** 32 - 1 - mask),
    network: intToIp(subnet.network),
    broadcast: prefix >= 31 ? null : intToIp(subnet.broadcast),
    first: intToIp(first),
    last: intToIp(last),
    total,
    hosts: last - first + 1,
    type: typeOf(subnet.network, subnet.broadcast),
    class: classOf(text),
    private: isPrivateSubnet(subnet),
    binary: {
      address: toBinary(ipToInt(text)),
      netmask: toBinary(mask),
      network: toBinary(subnet.network),
      broadcast: toBinary(subnet.broadcast)
    }
  }
}
