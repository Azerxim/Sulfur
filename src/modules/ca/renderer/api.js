/** Accès IPC au module Autorité de certification du process principal. */
const invoke = (action, ...args) => window.sulfur.invoke(`ca:${action}`, ...args)
const on = (event, listener) => window.sulfur.on(`ca:${event}`, listener)

export const caApi = {
  list: () => invoke('list'),
  createAuthority: (params) => invoke('authority:create', params),
  importAuthority: (params) => invoke('authority:import', params),
  importPkcs12: (params) => invoke('authority:importPkcs12', params),
  removeAuthority: (id) => invoke('authority:remove', id),
  issue: (id, params) => invoke('issue', id, params),
  sign: (id, params) => invoke('sign', id, params),
  revoke: (id, serial, reason) => invoke('revoke', id, serial, reason),
  remove: (id, serial) => invoke('remove', id, serial),
  updateCrl: (id) => invoke('crl', id),
  details: (id, serial) => invoke('details', id, serial),
  exportFile: (id, serial, format, options) => invoke('export', id, serial, format, options),
  pickFile: (kind) => invoke('pickFile', kind),
  openFolder: (id) => invoke('openFolder', id),
  hostNames: () => invoke('hostNames'),
  /** Serveur ACME (autorités de Sulfur). */
  acmeServer: {
    status: () => invoke('acme:server:status'),
    start: (config) => invoke('acme:server:start', config),
    stop: () => invoke('acme:server:stop'),
    logs: () => invoke('acme:server:logs'),
    clearLogs: () => invoke('acme:server:clearLogs'),
    accounts: () => invoke('acme:server:accounts'),
    onStatus: (fn) => on('acme:server:status', fn),
    onLog: (fn) => on('acme:server:log', fn)
  },
  /** Client ACME (signataires externes). */
  acmeClient: {
    accounts: () => invoke('acme:client:accounts'),
    createAccount: (params) => invoke('acme:client:createAccount', params),
    removeAccount: (id) => invoke('acme:client:removeAccount', id),
    status: () => invoke('acme:client:status'),
    order: (params) => invoke('acme:client:order', params),
    continueDns: () => invoke('acme:client:continue'),
    cancel: () => invoke('acme:client:cancel'),
    renew: (authorityId, serial) => invoke('acme:client:renew', authorityId, serial),
    revoke: (authorityId, serial, reason) => invoke('acme:client:revoke', authorityId, serial, reason),
    onStatus: (fn) => on('acme:client:status', fn)
  }
}
