import { instancesPointsApi } from '@azerxim/sulfur-sdk'
import { EXCEPTION_CODES, HTTP_STATUS_CODES } from '../shared/constants'

const counter = (id, name) => ({ id, name, dataType: 'Int32', numeric: true, writable: false })

const SERVER_POINTS = [
  counter('requests', 'requests'),
  counter('sessions', 'sessions'),
  counter('toolCalls', 'tool calls')
]
const CLIENT_POINTS = [
  { id: 'connected', name: 'connected', dataType: 'Boolean', numeric: true, writable: false },
  { id: 'latency', name: 'latency (ms)', dataType: 'Double', numeric: true, writable: false }
]

/** Compteurs du point d'accès d'un serveur simulé, indisponibles à l'arrêt. */
function endpointValue(endpoint, name) {
  if (!endpoint.server) return undefined
  if (name === 'requests') return endpoint.requests
  if (name === 'sessions') return endpoint.sessions.size
  return undefined
}

export function serverPoints(server) {
  const value = (name) =>
    name === 'toolCalls'
      ? server.running
        ? [...server.calls.values()].reduce((a, b) => a + b, 0)
        : undefined
      : endpointValue(server.endpoint, name)
  return {
    points: () => SERVER_POINTS,
    read: (ids) => Object.fromEntries(ids.map((id) => [id, value(id)])),
    setFaults: (faults) => server.setFaults(faults)
  }
}

export function clientPoints(client) {
  function value(name) {
    if (name === 'connected') return client.connected
    const last = client.history.findLast((e) => e.ms !== undefined && !e.error)
    return client.connected ? last?.ms : undefined
  }
  return {
    points: () => CLIENT_POINTS,
    read: (ids) => Object.fromEntries(ids.map((id) => [id, value(id)]))
  }
}

/**
 * Points de données du module MCP (contrat : `points.js` du SDK) ; les défauts visent les serveurs simulés.
 */
export function createPointsApi({ instances }) {
  return instancesPointsApi({
    name: 'MCP',
    instances,
    roles: { server: serverPoints, client: clientPoints },
    faultTypes: [
      { type: 'delay' },
      { type: 'noResponse' },
      { type: 'cut' },
      { type: 'exception', codes: EXCEPTION_CODES.map((code) => ({ value: code, label: String(code) })) },
      { type: 'badStatus', codes: HTTP_STATUS_CODES.map((code) => ({ value: code, label: `HTTP ${code}` })) }
    ]
  })
}
