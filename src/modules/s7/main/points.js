import { instanceSection, instancesPointsApi } from '@azerxim/sulfur-sdk'
import { DEFAULT_SERVER_CONFIG, RETURN_CODES } from '../shared/constants'
import { isNumericType } from '../shared/codec'
import { isNumericType as isPlusNumeric } from '../shared/plus/types'
import { t } from '../shared/i18n'

/** Codes de retour proposés pour le défaut « exception forcée ». */
export const FAULT_CODES = [
  { value: RETURN_CODES.HARDWARE_FAULT, label: '01 Hardware fault' },
  { value: RETURN_CODES.ACCESS_DENIED, label: '03 Access denied' },
  { value: RETURN_CODES.OUT_OF_RANGE, label: '05 Address out of range' },
  { value: RETURN_CODES.TYPE_NOT_SUPPORTED, label: '06 Data type not supported' },
  { value: RETURN_CODES.NOT_AVAILABLE, label: '0A Object does not exist' }
]

/** Points d'un automate simulé. */
export function serverPoints(server, instance, savedConfig = () => ({})) {
  const points = () =>
    server.status().config?.points ??
    savedConfig()[instanceSection('server', instance.id)]?.points ??
    DEFAULT_SERVER_CONFIG.points
  return {
    points: () =>
      points().map((p) => ({
        id: p.id,
        name: `${p.name} (${p.address})`,
        dataType: p.dataType,
        numeric: isNumericType(p.dataType) && !Number(p.count),
        writable: true
      })),
    // Seuls les points demandés sont lus : un flux scrute souvent quelques points parmi des milliers.
    read: (ids) => (server.server ? server.read(ids) : Object.fromEntries(ids.map((id) => [id, undefined]))),
    write: (id, value) => server.setValue(id, value),
    setFaults: (faults) => server.setFaults(faults)
  }
}

/**
 * Points d'un client : ses surveillances S7comm (nommées par leur adresse) et S7CommPlus (nommées
 * par leur symbole). `host` : client à deux protocoles (voir clientHost.js).
 */
export function clientPoints(host) {
  const classic = host.classic
  const plus = host.plus
  const plusNumeric = (dataType) => !!dataType && !dataType.startsWith('Array') && isPlusNumeric(dataType)
  return {
    points: () => [
      ...classic.status().watches.map((w) => ({
        id: w.id,
        name: w.label ? `${w.label} (${w.address})` : w.address,
        dataType: w.dataType,
        numeric: isNumericType(w.dataType),
        writable: true
      })),
      ...plus.status().watches.map((w) => ({
        id: w.id,
        name: w.label ? `${w.label} (${w.symbol})` : w.symbol,
        dataType: w.dataType ?? '',
        numeric: plusNumeric(w.dataType),
        writable: true
      }))
    ],
    read: (ids) =>
      Object.fromEntries(ids.map((id) => [id, (classic.last.get(id) ?? plus.last.get(id))?.value ?? undefined])),
    async write(id, value) {
      const watch = classic.watches.get(id)
      if (watch) return classic.writeValue(watch.address, watch.dataType, value, watch.length)
      const symbolic = plus.watches.get(id)
      if (symbolic) return plus.writeValue(symbolic.symbol, value)
      throw new Error(t('s7.errors.unknownWatch'))
    }
  }
}

/**
 * Points de données du module S7 pour les autres modules (contrat : `points.js` du SDK) : points
 * de chaque automate simulé et surveillances de chaque client, `<id instance>:<id>`.
 */
export function createPointsApi({ instances, savedConfig = () => ({}) }) {
  return instancesPointsApi({
    name: 'Siemens S7',
    instances,
    roles: { server: (server, instance) => serverPoints(server, instance, savedConfig), client: clientPoints },
    faultTypes: [
      { type: 'delay' },
      { type: 'noResponse' },
      { type: 'cut' },
      { type: 'exception', codes: FAULT_CODES, scope: true },
      { type: 'freeze', points: true }
    ]
  })
}
