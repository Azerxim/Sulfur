/** Accès IPC au module PLCSim Advanced du process principal. */
const invoke = (action, ...args) => window.sulfur.invoke(`plcsim:${action}`, ...args)
const on = (event, listener) => window.sulfur.on(`plcsim:${event}`, listener)

export const plcsimApi = {
  status: () => invoke('status'),
  connect: (options) => invoke('connect', options),
  /** Ferme une connexion (`id`, voir `connectionId`), ou toutes. */
  disconnect: (id) => invoke('disconnect', id ?? null),
  createInstance: (options) => invoke('createInstance', options),
  operate: (name, operation) => invoke('operate', name, operation),
  setIp: (name, suite) => invoke('setIp', name, suite),
  tags: (name, options) => invoke('tags', name, options),
  addWatch: (item) => invoke('addWatch', item),
  addWatches: (items) => invoke('addWatches', items),
  removeWatch: (id) => invoke('removeWatch', id),
  removeWatches: (ids) => invoke('removeWatches', ids),
  bulkRead: (name, items) => invoke('bulkRead', name, items),
  bulkWrite: (name, options) => invoke('bulkWrite', name, options),
  bulkUndo: () => invoke('bulkUndo'),
  exportCsv: (name, content) => invoke('exportCsv', name, content),
  importCsv: () => invoke('importCsv'),
  writeWatch: (id, value) => invoke('writeWatch', id, value),
  setPollInterval: (ms) => invoke('setPollInterval', ms),
  onStatus: (fn) => on('status', fn),
  onData: (fn) => on('data', fn)
}
