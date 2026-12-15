import { SERVICES } from '../shared/constants'
import { t } from '../shared/i18n'

export const serviceOf = (id) => SERVICES.find((s) => s.id === id)

const join = (...parts) => parts.filter((p) => p !== undefined && p !== null && p !== '').join(' · ')

/** Résumé d'une identification sur une ligne (fabricant, modèle, version…), vide sans identité. */
export function summarize(service) {
  const i = service.identity
  if (!i) return ''
  switch (service.id) {
    case 'modbus':
      return i.identification === false
        ? t('explorer.summary.modbusNoId', { unitId: i.unitId })
        : join(i.vendor, i.productName || i.modelName || i.productCode, i.revision)
    case 's7':
      return join(i.moduleType || i.orderCode, i.moduleName, i.version, i.cpuState && i.cpuState.toUpperCase())
    case 'opcua':
      return join(i.applicationName, i.productUri)
    case 'enip':
      return join(i.productName, t('explorer.summary.vendorId', { id: i.vendorId }), i.revision && `rev ${i.revision}`)
    case 'bacnet':
      return join(
        t('explorer.summary.bacnetDevice', { id: i.deviceInstance }),
        t('explorer.summary.vendorId', { id: i.vendorId })
      )
    case 'iec104':
      return t('explorer.summary.iec104')
    case 'mqtt':
      return t(`explorer.mqtt.${i.result}`, null, i.result)
    case 'http':
      return join(i.status, i.title || i.server)
    case 'snmp':
      return i.sysDescr || i.sysName || ''
    case 'ntp':
      return t('explorer.summary.ntp', { stratum: i.stratum, reference: i.reference })
    case 'rdp':
      return i.security ? t('explorer.summary.rdp', { security: i.security }) : ''
    default:
      return i.banner ?? ''
  }
}

/** Résumé d'un équipement : la première identification parlante, par ordre de priorité des services. */
export function deviceSummary(device) {
  const order = SERVICES.map((s) => s.id)
  const sorted = [...device.services].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  for (const service of sorted) {
    const text = summarize(service)
    if (text) return text
  }
  return ''
}

/** Champs d'une identité à afficher : [[libellé, valeur]], dans l'ordre reçu. */
export function identityFields(identity) {
  if (!identity) return []
  return Object.entries(identity)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([key, value]) => [
      t(`explorer.fields.${key}`, null, key),
      typeof value === 'boolean' ? (value ? t('explorer.yes') : t('explorer.no')) : String(value)
    ])
}

/** Libellé court d'un service trouvé (« Modbus TCP :502 »). */
export const serviceLabel = (service) => `${serviceOf(service.id)?.label ?? service.id} :${service.port}`

/** Texte recherché par le filtre : adresse, nom, services, ports et identifications. */
export const searchText = (device) =>
  [
    device.address,
    device.name,
    ...device.services.flatMap((s) => [
      serviceOf(s.id)?.label,
      String(s.port),
      ...Object.values(s.identity ?? {}).map(String)
    ])
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

const csvCell = (value) => {
  const s = String(value ?? '')
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Export CSV (séparateur « ; ») : une ligne par service trouvé. */
export function toCsv(devices) {
  const header = ['address', 'name', 'service', 'port', 'transport', 'tls', 'summary', 'details', 'error']
  const rows = devices.flatMap((d) =>
    d.services.map((s) => [
      d.address,
      d.name ?? '',
      serviceOf(s.id)?.label ?? s.id,
      s.port,
      s.transport,
      s.tls ? 'yes' : '',
      summarize(s),
      s.identity ? JSON.stringify(s.identity) : '',
      s.error ?? ''
    ])
  )
  return [header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')
}

/** Télécharge un texte comme fichier. */
export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
