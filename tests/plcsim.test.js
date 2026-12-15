import fs from 'fs'
import path from 'path'
import { EventEmitter } from 'events'
import { PassThrough } from 'stream'
import { afterEach, describe, expect, it } from 'vitest'
import { PlcsimBridge } from '@modules/plcsim/main/bridge'
import { PlcsimManager, detectApiPath, resolveApiPath, resolveRemote } from '@modules/plcsim/main/manager'
import { createPointsApi } from '@modules/plcsim/main/points'
import {
  bulkItems,
  compileRegex,
  expandTemplate,
  highlightMatch,
  matchTags,
  regexFromName,
  regexFromNode,
  wildcardToRegex
} from '@modules/plcsim/shared/bulk'
import { connectionId, connectionLabel, instanceRef, normalizeTargets } from '@modules/plcsim/shared/connections'
import { csvAssignments, detectDelimiter, formatCsv, parseCsv, tagsCsv } from '@modules/plcsim/shared/csv'
import { buildTree, expandTags, splitName } from '@modules/plcsim/shared/tags'
import { API_DLL } from '@modules/plcsim/shared/constants'
import { errorOf, sleep, tempDir } from './helpers'

describe('Chemin de l’API Simulation Runtime', () => {
  it('choisit la version la plus récente qui contient la DLL', async () => {
    const { dir, cleanup } = await tempDir('plcsim-api')
    try {
      for (const version of ['3.0', '8.0', '10.0']) fs.mkdirSync(path.join(dir, version))
      fs.writeFileSync(path.join(dir, '3.0', API_DLL.x64), '')
      fs.writeFileSync(path.join(dir, '8.0', API_DLL.x64), '')
      expect(detectApiPath(dir)).toBe(path.join(dir, '8.0'))
      expect(resolveApiPath(dir)).toBe(path.join(dir, '8.0'))
      expect(resolveApiPath(path.join(dir, '3.0'))).toBe(path.join(dir, '3.0'))
      expect(resolveApiPath(path.join(dir, '3.0', API_DLL.x64))).toBe(path.join(dir, '3.0', API_DLL.x64))
      expect(await errorOf(() => resolveApiPath(path.join(dir, '10.0')))).toMatch(/10\.0/)
      expect(await errorOf(() => resolveApiPath(path.join(dir, 'absent')))).toMatch(/absent/)
    } finally {
      await cleanup()
    }
  })
})

/** Processus simulé : répond aux requêtes du pont avec `handler(method, params)`. */
function fakeSpawn(handler, { ready = { apiVersion: '8.0' } } = {}) {
  return () => {
    const child = new EventEmitter()
    child.stdin = new PassThrough()
    child.stdout = new PassThrough()
    child.stderr = new PassThrough()
    child.kill = () => child.emit('exit', 1)
    let buffer = ''
    child.stdin.on('data', (chunk) => {
      buffer += chunk
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const { id, method, params } = JSON.parse(buffer.slice(0, index))
        buffer = buffer.slice(index + 1)
        if (method === 'exit') {
          child.stdout.write(`${JSON.stringify({ id, ok: true, result: null })}\n`)
          setTimeout(() => child.emit('exit', 0), 5)
          continue
        }
        try {
          child.stdout.write(`${JSON.stringify({ id, ok: true, result: handler(method, params) ?? null })}\n`)
        } catch (err) {
          child.stdout.write(`${JSON.stringify({ id, ok: false, error: err.message, code: err.code ?? null })}\n`)
        }
      }
    })
    setTimeout(() => child.stdout.write(`texte parasite\n${JSON.stringify({ event: 'ready', data: ready })}\n`), 5)
    return child
  }
}

describe('Pont PowerShell (protocole)', () => {
  it('démarre, appelle des méthodes et traduit les codes d’erreur de l’API', async () => {
    const bridge = new PlcsimBridge({
      scriptPath: 'bridge.ps1',
      apiPath: 'api',
      spawn: fakeSpawn((method) => {
        if (method === 'instances') return [{ id: 0, name: 'PLC_1' }]
        throw Object.assign(new Error('Error Code: -52, IsEmpty'), { code: 'IsEmpty' })
      })
    })
    expect(await bridge.start()).toEqual({ apiVersion: '8.0' })
    expect(await bridge.call('instances')).toEqual([{ id: 0, name: 'PLC_1' }])
    expect(await errorOf(bridge.call('run'))).toMatch(/TIA Portal/)
    await bridge.stop()
    expect(await errorOf(bridge.call('instances'))).toMatch(/Not connected/)
  })

  it('signale un échec de chargement de l’API', async () => {
    const spawn = () => {
      const child = new EventEmitter()
      Object.assign(child, { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() })
      setTimeout(() => child.stdout.write(`${JSON.stringify({ event: 'fatal', error: 'DLL not found' })}\n`), 5)
      return child
    }
    const bridge = new PlcsimBridge({ scriptPath: 's', apiPath: 'a', spawn })
    expect(await errorOf(bridge.start())).toMatch(/DLL not found/)
  })

  /** Processus qui écrit `messages` puis se termine avec `code` (null : reste ouvert). */
  const scriptedSpawn =
    (messages, code = null, calls = []) =>
    (command, args) => {
      calls.push(args)
      const child = new EventEmitter()
      Object.assign(child, { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() })
      child.kill = () => child.emit('exit', 1)
      setTimeout(() => {
        for (const m of messages) child.stdout.write(`${JSON.stringify(m)}\n`)
        if (code !== null) setTimeout(() => child.emit('exit', code), 5)
      }, 5)
      return child
    }
  const remote = { host: 'atelier-pc', ip: '192.168.0.20', port: 50000 }

  it('transmet le PC distant au script et traduit un échec de connexion', async () => {
    const calls = []
    const fatal = {
      event: 'fatal',
      stage: 'remote',
      error: 'Error Code: -10, ConnectionError',
      code: 'ConnectionError'
    }
    const bridge = new PlcsimBridge({ scriptPath: 's', apiPath: 'a', remote, spawn: scriptedSpawn([fatal], 1, calls) })
    const message = await errorOf(bridge.start())
    expect(calls[0].slice(-4)).toEqual(['-RemoteIp', '192.168.0.20', '-RemotePort', '50000'])
    expect(message).toMatch(/atelier-pc \(192\.168\.0\.20:50000\)/)
    expect(message).toMatch(/no Runtime Manager reachable/)
  })

  it('signale la perte de la connexion distante', async () => {
    const messages = [{ event: 'ready', data: { apiVersion: '8.0' } }, { event: 'lost' }]
    const bridge = new PlcsimBridge({ scriptPath: 's', apiPath: 'a', remote, spawn: scriptedSpawn(messages, 3) })
    await bridge.start()
    const exited = new Promise((resolve) => bridge.once('exit', resolve))
    expect((await exited).message).toMatch(/Connection to the Runtime Manager of atelier-pc .* lost/)
  })

  it('lance le pont sans argument distant en local', async () => {
    const calls = []
    const bridge = new PlcsimBridge({
      scriptPath: 's',
      apiPath: 'a',
      spawn: scriptedSpawn([{ event: 'ready', data: {} }], null, calls)
    })
    await bridge.start()
    expect(calls[0]).not.toContain('-RemoteIp')
    bridge.child.emit('exit', 0)
  })
})

describe('Runtime Manager distant', () => {
  it('valide le PC et le port, et résout un nom en adresse IPv4', async () => {
    const lookup = async (host) => {
      if (host === 'atelier-pc') return { address: '192.168.0.20', family: 4 }
      throw new Error('ENOTFOUND')
    }
    expect(await resolveRemote({ remoteHost: ' 10.0.0.5 ', remotePort: '50000' }, lookup)).toEqual({
      host: '10.0.0.5',
      ip: '10.0.0.5',
      port: 50000
    })
    expect(await resolveRemote({ remoteHost: 'atelier-pc', remotePort: 50001 }, lookup)).toEqual({
      host: 'atelier-pc',
      ip: '192.168.0.20',
      port: 50001
    })
    expect(await errorOf(resolveRemote({ remoteHost: '', remotePort: 50000 }, lookup))).toMatch(/remote PC/)
    expect(await errorOf(resolveRemote({ remoteHost: '10.0.0.5', remotePort: 70000 }, lookup))).toMatch(/70000/)
    expect(await errorOf(resolveRemote({ remoteHost: 'absent', remotePort: 50000 }, lookup))).toMatch(/absent/)
  })
})

/** API PLCSim factice : instances, zones I / Q / M et variables nommées. */
function fakeRuntime() {
  const state = {
    instances: [{ id: 3, name: 'PLC_1', cpuType: 'CPU1516', state: 'Run', ip: ['192.168.0.1'] }],
    areas: { I: new Array(16).fill(0), Q: new Array(16).fill(0), M: new Array(64).fill(0) },
    tags: { 'Motor.Speed': 12.5, 'Motor.On': true },
    tagEntries: [{ name: 'Motor.Speed', area: 'DataBlock', dataType: 'Real', primitive: 'Float', offset: 0, bit: 0 }],
    calls: []
  }
  const handler = (method, params) => {
    state.calls.push({ method, params })
    switch (method) {
      case 'instances':
        return state.instances
      case 'create':
        state.instances.push({ id: 7, name: params.name, cpuType: params.cpuType, state: 'Off', ip: [] })
        return 7
      case 'powerOn':
        state.instances.find((i) => i.id === params.id).state = 'Stop'
        return 'OK'
      case 'tags':
        return state.tagEntries
      case 'powerOff':
        state.instances.find((i) => i.id === params.id).state = 'Off'
        return null
      case 'read':
        return params.items.map((item) =>
          item.kind === 'area'
            ? { value: state.areas[item.area].slice(item.offset, item.offset + item.length) }
            : item.name in state.tags
              ? { value: state.tags[item.name] }
              : { error: 'Error Code: -4, DoesNotExist', code: 'DoesNotExist' }
        )
      case 'write':
        state.tags[params.name] = params.value
        return null
      case 'writeMany':
        return params.items.map((item) => {
          if (!(item.name in state.tags)) return { error: 'Error Code: -4, DoesNotExist', code: 'DoesNotExist' }
          state.tags[item.name] = item.value
          return { ok: true }
        })
      case 'writeArea':
        params.bytes.forEach((b, i) => (state.areas[params.area][params.offset + i] = b))
        return null
      case 'writeBit': {
        const area = state.areas[params.area]
        area[params.offset] = params.value
          ? area[params.offset] | (1 << params.bit)
          : area[params.offset] & ~(1 << params.bit)
        return null
      }
      default:
        return null
    }
  }
  return { state, handler }
}

describe('Gestionnaire PLCSim Advanced', () => {
  let manager
  let dir

  afterEach(async () => {
    await manager?.disconnect()
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
    manager = null
    dir = null
  })

  async function connected(runtime = fakeRuntime(), extra = {}) {
    ;({ dir } = await tempDir('plcsim'))
    fs.writeFileSync(path.join(dir, API_DLL.x64), '')
    const events = { data: [], watches: [] }
    manager = new PlcsimManager({
      dataDir: dir,
      scriptSource: '# script',
      platform: 'win32',
      createBridge: (options) => {
        events.bridgeOptions = options
        return new PlcsimBridge({ ...options, spawn: fakeSpawn(runtime.handler) })
      },
      onData: (d) => events.data.push(d),
      onWatches: (w) => events.watches.push(w),
      ...extra
    })
    await manager.connect({ apiPath: dir })
    return { runtime, events }
  }

  it('n’est disponible que sous Windows', async () => {
    manager = new PlcsimManager({ dataDir: '.', scriptSource: '', platform: 'linux' })
    expect(manager.status().supported).toBe(false)
    expect(await errorOf(manager.connect())).toMatch(/Windows/)
  })

  it('écrit le script du pont avec un BOM et liste les instances', async () => {
    const { events } = await connected()
    expect(fs.readFileSync(events.bridgeOptions.scriptPath, 'utf8')).toBe('﻿# script')
    expect(events.bridgeOptions.apiPath).toBe(dir)
    expect(manager.status()).toMatchObject({ connected: true, info: { apiVersion: '8.0' } })
    expect(manager.status().instances.map((i) => i.name)).toEqual(['PLC_1'])
  })

  it('se connecte au Runtime Manager d’un PC distant', async () => {
    ;({ dir } = await tempDir('plcsim'))
    fs.writeFileSync(path.join(dir, API_DLL.x64), '')
    let options
    manager = new PlcsimManager({
      dataDir: dir,
      scriptSource: '',
      platform: 'win32',
      lookup: async () => ({ address: '192.168.0.20', family: 4 }),
      createBridge: (o) => {
        options = o
        return new PlcsimBridge({ ...o, spawn: fakeSpawn(fakeRuntime().handler) })
      }
    })
    await manager.connect({ apiPath: dir, mode: 'remote', remoteHost: 'atelier-pc', remotePort: 50000 })
    const remote = { host: 'atelier-pc', ip: '192.168.0.20', port: 50000 }
    expect(options.remote).toEqual(remote)
    expect(manager.status()).toMatchObject({ connected: true, remote })
    await manager.disconnect()
    expect(manager.status().remote).toBeNull()
    expect(await errorOf(manager.connect({ apiPath: dir, mode: 'remote' }))).toMatch(/remote PC/)
  })

  it('crée et met sous tension une instance', async () => {
    const { runtime } = await connected()
    expect(await errorOf(manager.createInstance({ name: 'PLC_1' }))).toMatch(/already exists/)
    await manager.createInstance({ name: ' Line_2 ', cpuType: 'CPU1518' })
    expect(runtime.state.calls.find((c) => c.method === 'create').params).toEqual({
      name: 'Line_2',
      cpuType: 'CPU1518'
    })
    const result = await manager.operate('Line_2', 'powerOn')
    expect(result.warning).toBeNull()
    const call = runtime.state.calls.find((c) => c.method === 'powerOn')
    expect(call.params).toEqual({ id: 7, timeout: 60_000 })
    expect(manager.instance('Line_2').state).toBe('Stop')
    expect(await errorOf(manager.operate('Line_2', 'format'))).not.toBe('OK')
    expect(await errorOf(manager.setIp('PLC_1', { ip: '300.1.1.1', mask: '255.255.255.0' }))).toMatch(/IP address/)
  })

  it('surveille et écrit des adresses et des variables', async () => {
    const { runtime, events } = await connected()
    manager.addWatch({ instance: 'PLC_1', kind: 'address', address: 'MD4', dataType: 'Real', label: 'Débit' })
    manager.addWatch({ instance: 'PLC_1', kind: 'address', address: 'I0.3', dataType: 'Bool' })
    const {
      tags: [tag]
    } = await manager.tags('PLC_1')
    expect(tag.type).toBe('Float')
    manager.addWatch({ instance: 'PLC_1', kind: 'tag', name: tag.name, type: tag.type, dataType: tag.dataType })
    manager.addWatch({ instance: 'PLC_1', kind: 'tag', name: 'Missing', type: 'Bool' })
    manager.addWatch({ instance: 'PLC_9', kind: 'address', address: 'MB0', dataType: 'Byte' })
    expect(
      await errorOf(() =>
        manager.addWatch({ instance: 'PLC_1', kind: 'address', address: 'DB1.DBW0', dataType: 'Int' })
      )
    ).toMatch(/inputs/)
    expect(events.watches.at(-1)).toHaveLength(5)

    const [md4, i03, speed, missing, unknown] = manager.status().watches
    await manager.writeWatch(md4.id, '2.5')
    expect(runtime.state.areas.M.slice(4, 8)).toEqual([0x40, 0x20, 0, 0])
    await manager.writeWatch(i03.id, true)
    expect(runtime.state.areas.I[0]).toBe(8)
    await manager.writeWatch(speed.id, '40')
    expect(runtime.state.tags['Motor.Speed']).toBe(40)

    await manager.poll()
    const values = createPointsApi({ manager }).read([md4.id, i03.id, speed.id, missing.id])
    expect(values).toEqual({ [md4.id]: 2.5, [i03.id]: true, [speed.id]: 40, [missing.id]: undefined })
    expect(manager.last.get(missing.id).error).toMatch(/does not exist/)
    expect(manager.last.get(unknown.id).error).toMatch(/PLC_9/)

    const points = createPointsApi({ manager }).points()
    expect(points[0]).toMatchObject({ group: 'plc', name: 'PLC_1 · Débit', numeric: true, writable: true })
    await createPointsApi({ manager }).write(md4.id, 1)
    expect(runtime.state.areas.M.slice(4, 8)).toEqual([0x3f, 0x80, 0, 0])
  })

  it('restaure les surveillances valides et signale l’arrêt du pont', async () => {
    const { runtime } = await connected()
    manager.restoreWatches([
      { id: 'a', instance: 'PLC_1', kind: 'address', address: 'QW2', dataType: 'Int' },
      { id: 'b', instance: 'PLC_1', kind: 'address', address: 'DB1.DBW0', dataType: 'Int' },
      { id: 'c', instance: 'PLC_1', kind: 'tag', name: 'Motor.On', type: 'Bool' },
      { id: 'd', instance: 'PLC_1', kind: 'tag' }
    ])
    expect([...manager.watches.keys()]).toEqual(['a', 'c'])
    expect(runtime.state.calls.some((c) => c.method === 'instances')).toBe(true)
    manager.bridge.child.emit('exit', 3)
    await sleep(10)
    expect(manager.status()).toMatchObject({ connected: false })
    expect(manager.status().error).toMatch(/code 3/)
  })
})

describe('Modifications groupées', () => {
  const tags = [
    { name: 'Motor_1.Speed', dataType: 'Real', type: 'Float' },
    { name: 'Motor_2.Speed', dataType: 'Int', type: 'Int16' },
    { name: 'Motor_1.On', dataType: 'Bool', type: 'Bool' },
    { name: 'Valve.Name', dataType: 'String', type: 'String' }
  ]

  it('sélectionne les variables par expression régulière et reprend les groupes capturés', async () => {
    expect(compileRegex('  ')).toBeNull()
    expect(await errorOf(() => compileRegex('Motor_('))).toMatch(/Invalid regular expression/)
    const regex = compileRegex('^motor_(?<n>\\d+)\\.speed$')
    expect(matchTags(tags, regex).map((tag) => tag.name)).toEqual(['Motor_1.Speed', 'Motor_2.Speed'])
    expect(matchTags(tags, compileRegex('^motor_', { caseSensitive: true }))).toEqual([])
    expect(matchTags(tags, compileRegex('Motor'), { dataType: 'Bool' }).map((tag) => tag.name)).toEqual(['Motor_1.On'])

    const match = 'Motor_12.Speed'.match(regex)
    expect(expandTemplate('$1$<n>0 $& $$ $9', match)).toBe('12120 Motor_12.Speed $ $9')
    expect(bulkItems(tags, compileRegex('Motor_(\\d)'), 'set', '$10')).toEqual([
      { name: 'Motor_1.Speed', type: 'Float', value: '10' },
      { name: 'Motor_2.Speed', type: 'Int16', value: '20' },
      { name: 'Motor_1.On', type: 'Bool', value: '10' },
      { name: 'Valve.Name', type: 'String', value: '$10' }
    ])
    expect(bulkItems(tags, compileRegex('.'), 'toggle', 'x').map((i) => i.name)).toEqual(['Motor_1.On'])
    expect(bulkItems(tags, compileRegex('.'), 'add', '5').map((i) => [i.name, i.value])).toEqual([
      ['Motor_1.Speed', '5'],
      ['Motor_2.Speed', '5']
    ])
  })

  describe('gestionnaire', () => {
    let manager
    let dir

    afterEach(async () => {
      await manager?.disconnect()
      if (dir) fs.rmSync(dir, { recursive: true, force: true })
      manager = null
      dir = null
    })

    async function connected() {
      ;({ dir } = await tempDir('plcsim'))
      fs.writeFileSync(path.join(dir, API_DLL.x64), '')
      const runtime = fakeRuntime()
      Object.assign(runtime.state.tags, { 'Motor_2.Speed': 7, 'Motor_3.Speed': 1 })
      manager = new PlcsimManager({
        dataDir: dir,
        scriptSource: '',
        platform: 'win32',
        createBridge: (o) => new PlcsimBridge({ ...o, spawn: fakeSpawn(runtime.handler) })
      })
      await manager.connect({ apiPath: dir })
      return runtime
    }

    it('écrit, inverse et incrémente plusieurs variables en une requête', async () => {
      const runtime = await connected()
      const set = await manager.bulkWrite('PLC_1', {
        operation: 'set',
        items: [
          { name: 'Motor_2.Speed', type: 'Int16', value: '41.6' },
          { name: 'Motor_3.Speed', type: 'Int16', value: 'abc' },
          { name: 'Missing', type: 'Bool', value: 'true' }
        ]
      })
      expect(set[0]).toEqual({ name: 'Motor_2.Speed', value: 42, error: null })
      expect(set[1].error).toMatch(/abc/)
      expect(set[2].error).toMatch(/does not exist/)
      expect(runtime.state.calls.filter((c) => c.method === 'writeMany')).toHaveLength(1)
      expect(runtime.state.tags['Motor_2.Speed']).toBe(42)

      const add = await manager.bulkWrite('PLC_1', {
        operation: 'add',
        items: [
          { name: 'Motor_2.Speed', type: 'Int16', value: '-2' },
          { name: 'Motor.Speed', type: 'Float', value: '-2' },
          { name: 'Motor.On', type: 'Bool', value: '1' }
        ]
      })
      expect(add.map((r) => r.value)).toEqual([40, 10.5, null])
      expect(add[2].error).toMatch(/numeric/)

      const toggle = await manager.bulkWrite('PLC_1', {
        operation: 'toggle',
        items: [
          { name: 'Motor.On', type: 'Bool' },
          { name: 'Missing', type: 'Bool' }
        ]
      })
      expect(toggle[0].value).toBe(false)
      expect(toggle[1].error).toMatch(/does not exist/)
      expect(runtime.state.tags['Motor.On']).toBe(false)

      expect(await manager.bulkRead('PLC_1', [{ name: 'Motor_2.Speed', type: 'Int16' }])).toEqual([
        { name: 'Motor_2.Speed', value: 40, error: null }
      ])
      expect(await errorOf(manager.bulkWrite('PLC_1', { operation: 'scale', items: [] }))).toMatch(/scale/)

      // La dernière modification (inversion de Motor.On) est annulée.
      expect(manager.status().bulkUndo).toMatchObject({ instance: 'PLC_1', operation: 'toggle', count: 1 })
      const undone = await manager.bulkUndo()
      expect(undone).toEqual([{ name: 'Motor.On', value: true, error: null }])
      expect(runtime.state.tags['Motor.On']).toBe(true)
      expect(manager.status().bulkUndo).toBeNull()
      expect(await errorOf(manager.bulkUndo())).toMatch(/undo/)

      await manager.bulkWrite('PLC_1', {
        operation: 'set',
        items: [
          { name: 'Motor_2.Speed', type: 'Int16', value: '5' },
          { name: 'Motor_3.Speed', type: 'Int16', value: '6' }
        ]
      })
      await manager.bulkUndo()
      expect([runtime.state.tags['Motor_2.Speed'], runtime.state.tags['Motor_3.Speed']]).toEqual([40, 1])
      expect(await errorOf(manager.bulkWrite('PLC_9', { items: [] }))).toMatch(/PLC_9/)
    })

    it('ajoute et retire des surveillances en une fois, sans doublon', async () => {
      await connected()
      const items = ['Motor_2.Speed', 'Motor_3.Speed'].map((name) => ({
        instance: 'PLC_1',
        kind: 'tag',
        name,
        type: 'Int16'
      }))
      manager.addWatches(items)
      manager.addWatches(items)
      expect(manager.status().watches.map((w) => w.name)).toEqual(['Motor_2.Speed', 'Motor_3.Speed'])
      expect(await errorOf(() => manager.addWatches([...items, { instance: 'PLC_1', kind: 'tag' }]))).toMatch(/name/)
      expect(manager.watches.size).toBe(2)
      manager.removeWatches(manager.status().watches.map((w) => w.id))
      expect(manager.watches.size).toBe(0)
    })
  })
})

describe('Connexions multiples', () => {
  it('identifie les connexions et les instances, et reprend les anciens réglages', () => {
    expect(connectionId({ mode: 'local', host: 'x' })).toBe('local')
    expect(connectionId({ mode: 'remote', host: ' PC-Atelier ', port: '50000' })).toBe('remote:pc-atelier:50000')
    expect(connectionLabel({ mode: 'remote', host: 'pc', port: 50000 })).toBe('pc')
    expect(connectionLabel({ mode: 'remote', host: 'pc', port: 50001 })).toBe('pc:50001')
    expect(instanceRef({ mode: 'local' }, 'PLC_1')).toBe('PLC_1')
    expect(instanceRef({ mode: 'remote', host: '10.0.0.5', port: 50001 }, 'PLC_1')).toBe('10.0.0.5:50001/PLC_1')

    expect(normalizeTargets({ mode: 'remote', remoteHost: 'pc', remotePort: 50002, autoConnect: true })).toEqual([
      { key: 'local', mode: 'local', host: '', port: 50000, autoConnect: false },
      { key: 'remote-0', mode: 'remote', host: 'pc', port: 50002, autoConnect: true }
    ])
    expect(normalizeTargets({ autoConnect: true })).toEqual([
      { key: 'local', mode: 'local', host: '', port: 50000, autoConnect: true }
    ])
    // La cible locale est toujours présente et en premier.
    const targets = normalizeTargets({ targets: [{ key: 'a', mode: 'remote', host: 'h' }] })
    expect(targets.map((x) => x.key)).toEqual(['local', 'a'])
  })

  describe('gestionnaire', () => {
    let manager
    let dir

    afterEach(async () => {
      await manager?.disconnect()
      if (dir) fs.rmSync(dir, { recursive: true, force: true })
      manager = null
      dir = null
    })

    async function connectedToAll() {
      ;({ dir } = await tempDir('plcsim'))
      fs.writeFileSync(path.join(dir, API_DLL.x64), '')
      const runtimes = { local: fakeRuntime(), '10.0.0.5': fakeRuntime(), '10.0.0.6': fakeRuntime() }
      runtimes['10.0.0.5'].state.tags['Motor.Speed'] = 99
      runtimes['10.0.0.6'].state.instances = [{ id: 1, name: 'Line', cpuType: 'CPU1518', state: 'Run', ip: [] }]
      manager = new PlcsimManager({
        dataDir: dir,
        scriptSource: '',
        platform: 'win32',
        createBridge: (o) => new PlcsimBridge({ ...o, spawn: fakeSpawn(runtimes[o.remote?.ip ?? 'local'].handler) })
      })
      await manager.connect({ apiPath: dir })
      await manager.connect({ apiPath: dir, mode: 'remote', remoteHost: '10.0.0.5', remotePort: 50000 })
      await manager.connect({ apiPath: dir, mode: 'remote', remoteHost: '10.0.0.6', remotePort: 50001 })
      return runtimes
    }

    it('pilote ensemble les instances de ce PC et de plusieurs PC distants', async () => {
      const runtimes = await connectedToAll()
      const status = manager.status()
      expect(status.connections.map((c) => [c.id, c.connected])).toEqual([
        ['local', true],
        ['remote:10.0.0.5:50000', true],
        ['remote:10.0.0.6:50001', true]
      ])
      expect(status.instances.map((i) => i.ref)).toEqual(['PLC_1', '10.0.0.5/PLC_1', '10.0.0.6:50001/Line'])
      // Un nom seul désigne l'instance de ce PC, ou l'instance unique qui le porte.
      expect(manager.findInstance('PLC_1').connection).toBe('local')
      expect(manager.findInstance('Line').ref).toBe('10.0.0.6:50001/Line')

      await manager.operate('10.0.0.5/PLC_1', 'stop')
      expect(runtimes['10.0.0.5'].state.calls.some((c) => c.method === 'stop')).toBe(true)
      expect(runtimes.local.state.calls.some((c) => c.method === 'stop')).toBe(false)

      manager.addWatch({ instance: 'PLC_1', kind: 'tag', name: 'Motor.Speed', type: 'Float' })
      manager.addWatch({ instance: '10.0.0.5/PLC_1', kind: 'tag', name: 'Motor.Speed', type: 'Float' })
      const [local, remote] = manager.status().watches
      await sleep(20)
      await manager.poll()
      expect(manager.last.get(local.id).value).toBe(12.5)
      expect(manager.last.get(remote.id).value).toBe(99)

      await manager.createInstance({ name: 'New', connection: 'remote:10.0.0.6:50001' })
      expect(runtimes['10.0.0.6'].state.calls.find((c) => c.method === 'create').params.name).toBe('New')
      expect(await errorOf(manager.createInstance({ name: 'Line', connection: 'remote:10.0.0.6:50001' }))).toMatch(
        /already exists/
      )

      // Perte d'un PC distant : les autres connexions restent ouvertes.
      manager.connections.get('remote:10.0.0.5:50000').bridge.child.emit('exit', 3)
      await sleep(10)
      const after = manager.status()
      expect(after.connected).toBe(true)
      expect(after.connections.find((c) => c.id === 'remote:10.0.0.5:50000')).toMatchObject({ connected: false })
      expect(after.instances.map((i) => i.ref)).not.toContain('10.0.0.5/PLC_1')
      await manager.poll()
      expect(manager.last.get(remote.id).error).toMatch(/10\.0\.0\.5\/PLC_1/)

      await manager.disconnect('local')
      expect(manager.status().connections.map((c) => c.id)).toEqual(['remote:10.0.0.5:50000', 'remote:10.0.0.6:50001'])
      expect(manager.status().connected).toBe(true)
    })

    it('écrit en groupe sur toutes les instances sous tension et annule partout', async () => {
      const runtimes = await connectedToAll()
      // Une instance hors tension n'est pas écrite ; une variable absente est signalée sur son instance.
      runtimes['10.0.0.5'].state.instances.push({ id: 9, name: 'Spare', cpuType: 'CPU1516', state: 'Off', ip: [] })
      delete runtimes['10.0.0.6'].state.tags['Motor.On']
      await manager.refreshAll()

      const add = await manager.bulkWrite('PLC_1', {
        operation: 'add',
        items: [{ name: 'Motor.Speed', type: 'Float', value: '1' }],
        allInstances: true
      })
      expect(add[0]).toMatchObject({ name: 'Motor.Speed', value: 13.5, error: null })
      expect(add[0].instances).toEqual([
        { instance: 'PLC_1', value: 13.5, error: null },
        { instance: '10.0.0.5/PLC_1', value: 100, error: null },
        { instance: '10.0.0.6:50001/Line', value: 13.5, error: null }
      ])
      expect(runtimes['10.0.0.5'].state.tags['Motor.Speed']).toBe(100)
      expect(runtimes['10.0.0.6'].state.tags['Motor.Speed']).toBe(13.5)

      const toggle = await manager.bulkWrite('PLC_1', {
        operation: 'toggle',
        items: [{ name: 'Motor.On', type: 'Bool' }],
        allInstances: true
      })
      expect(toggle[0].error).toBeNull()
      expect(toggle[0].instances.map((i) => i.instance)).not.toContain('10.0.0.5/Spare')
      expect(toggle[0].instances[2].error).toMatch(/does not exist/)
      expect([runtimes.local.state.tags['Motor.On'], runtimes['10.0.0.5'].state.tags['Motor.On']]).toEqual([
        false,
        false
      ])
      expect(manager.status().bulkUndo).toMatchObject({
        instance: 'PLC_1',
        instances: ['PLC_1', '10.0.0.5/PLC_1'],
        operation: 'toggle',
        count: 1
      })

      const undone = await manager.bulkUndo()
      expect(undone).toEqual([
        {
          name: 'Motor.On',
          value: true,
          error: null,
          instances: [
            { instance: 'PLC_1', value: true, error: null },
            { instance: '10.0.0.5/PLC_1', value: true, error: null }
          ]
        }
      ])
      expect([runtimes.local.state.tags['Motor.On'], runtimes['10.0.0.5'].state.tags['Motor.On']]).toEqual([true, true])

      // Sans l'option, seule l'instance choisie est écrite.
      const one = await manager.bulkWrite('PLC_1', {
        operation: 'set',
        items: [{ name: 'Motor.Speed', type: 'Float', value: '0' }]
      })
      expect(one).toEqual([{ name: 'Motor.Speed', value: 0, error: null }])
      expect(runtimes['10.0.0.5'].state.tags['Motor.Speed']).toBe(100)
    })
  })
})

describe('Table des variables : structures et tableaux', () => {
  const entries = [
    { name: 'DB.Speed', dataType: 'Real', primitive: 'Float' },
    { name: 'DB.Tab', dataType: 'Int', primitive: 'Int16', dimensions: [{ start: 1, count: 3 }] },
    { name: 'DB.Grid', dataType: 'Bool', primitive: 'Bool', dimensions: { start: 0, count: 2 } },
    { name: 'DB.Motors', dataType: 'Struct', primitive: 'Struct', dimensions: [{ start: 0, count: 2 }] },
    { name: 'DB.Motors.On', dataType: 'Bool', primitive: 'Bool' },
    { name: 'DB.Motors.Axes', dataType: 'Struct', primitive: 'Struct', dimensions: [{ start: 0, count: 2 }] },
    { name: 'DB.Motors.Axes.Pos', dataType: 'LReal', primitive: 'Double' },
    { name: 'DB.Name', dataType: 'String', primitive: 'Struct' },
    { name: 'DB.Opaque', dataType: 'Struct', primitive: 'Struct' }
  ]

  it('développe les tableaux, y compris les membres des tableaux de structures', () => {
    const { tags, truncated } = expandTags(entries)
    expect(truncated).toBe(false)
    expect(tags.map((tag) => tag.name)).toEqual([
      'DB.Speed',
      'DB.Tab[1]',
      'DB.Tab[2]',
      'DB.Tab[3]',
      'DB.Grid[0]',
      'DB.Grid[1]',
      'DB.Motors[0].On',
      'DB.Motors[1].On',
      'DB.Motors[0].Axes[0].Pos',
      'DB.Motors[0].Axes[1].Pos',
      'DB.Motors[1].Axes[0].Pos',
      'DB.Motors[1].Axes[1].Pos',
      'DB.Name'
    ])
    expect(tags[0]).not.toHaveProperty('dimensions')
    expect(expandTags(entries, { maxArray: 2 }).truncated).toBe(true)
    expect(expandTags(entries, { maxTags: 3 }).tags).toHaveLength(3)
    // Membres déjà indicés par l'API : laissés tels quels.
    expect(expandTags([{ name: 'DB.Motors[0].On', dataType: 'Bool', primitive: 'Bool' }]).tags[0].name).toBe(
      'DB.Motors[0].On'
    )
  })

  it('construit l’arborescence des blocs, structures et tableaux', () => {
    expect(splitName('"DB 1".Tab[3,1].x')).toEqual(['"DB 1"', 'Tab', '[3,1]', 'x'])
    const root = buildTree(expandTags(entries).tags)
    expect(root.count).toBe(13)
    const [db] = root.children
    expect(db.label).toBe('DB')
    const motors = db.children.find((c) => c.label === 'Motors')
    expect(motors).toMatchObject({ path: 'DB.Motors', isArray: true, count: 6 })
    const axis = motors.children[1].children.find((c) => c.label === 'Axes').children[0]
    expect(axis.path).toBe('DB.Motors[1].Axes[0]')
    expect(axis.children[0]).toMatchObject({ path: 'DB.Motors[1].Axes[0].Pos', tag: { dataType: 'LReal' } })
  })

  describe('gestionnaire', () => {
    let manager
    let dir

    afterEach(async () => {
      await manager?.disconnect()
      if (dir) fs.rmSync(dir, { recursive: true, force: true })
      manager = null
      dir = null
    })

    it('garde la table lue pour les autres onglets et l’oublie à la mise hors tension', async () => {
      ;({ dir } = await tempDir('plcsim'))
      fs.writeFileSync(path.join(dir, API_DLL.x64), '')
      const runtime = fakeRuntime()
      runtime.state.tagEntries = entries
      manager = new PlcsimManager({
        dataDir: dir,
        scriptSource: '',
        platform: 'win32',
        createBridge: (o) => new PlcsimBridge({ ...o, spawn: fakeSpawn(runtime.handler) })
      })
      await manager.connect({ apiPath: dir })
      expect(await manager.tags('PLC_1', { cachedOnly: true })).toBeNull()
      const table = await manager.tags('PLC_1', { hmiOnly: false })
      expect(table).toMatchObject({ instance: 'PLC_1', hmiOnly: false, truncated: false })
      expect(table.tags.find((tag) => tag.name === 'DB.Motors[1].Axes[0].Pos').type).toBe('Double')
      expect(table.tags.find((tag) => tag.name === 'DB.Name').type).toBe('String')
      expect(await manager.tags('PLC_1', { cachedOnly: true })).toBe(table)
      expect(runtime.state.calls.filter((c) => c.method === 'tags')).toHaveLength(1)
      await manager.operate('PLC_1', 'powerOff')
      expect(await manager.tags('PLC_1', { cachedOnly: true })).toBeNull()
    })
  })
})

describe('Fichiers CSV', () => {
  it('lit les séparateurs, guillemets et en-têtes', () => {
    expect(detectDelimiter('a,b;c;d\n')).toBe(';')
    expect(detectDelimiter('"a;b",c\n')).toBe(',')
    expect(detectDelimiter('a\tb\n')).toBe('\t')
    expect(parseCsv('﻿Name;Value\r\n"Tab[0]";"dit ""oui"""\r\n\r\nx;"a;b\nc"')).toEqual([
      ['Name', 'Value'],
      ['Tab[0]', 'dit "oui"'],
      ['x', 'a;b\nc']
    ])
    expect(csvAssignments('Nom;Type;Valeur\nMotor.On;Bool;true\n;;\nMotor.Speed;Real;\n')).toEqual({
      rows: [
        { line: 2, name: 'Motor.On', value: 'true' },
        { line: 4, name: 'Motor.Speed', value: '' }
      ],
      errors: []
    })
    expect(csvAssignments('Motor.On,1\nSeul\n')).toEqual({
      rows: [{ line: 1, name: 'Motor.On', value: '1' }],
      errors: [{ line: 2, name: 'Seul', message: 'missingValue' }]
    })
  })

  it('exporte les variables dans un fichier réimportable', () => {
    const tags = [
      { name: 'A;1', dataType: 'String' },
      { name: 'B', dataType: 'Bool' },
      { name: 'C', dataType: 'Int' }
    ]
    const text = tagsCsv(tags, { 'A;1': { value: 'x' }, B: { value: false }, C: { error: 'DoesNotExist' } })
    expect(text).toBe('Name;DataType;Value\r\n"A;1";String;x\r\nB;Bool;false\r\nC;Int;\r\n')
    expect(csvAssignments(text).rows.map((r) => [r.name, r.value])).toEqual([
      ['A;1', 'x'],
      ['B', 'false'],
      ['C', '']
    ])
    expect(formatCsv([['a', 'b"c']], ',')).toBe('a,"b""c"\r\n')
  })
})

describe('Aide à l’écriture des expressions', () => {
  it('convertit les jokers, les noms et les nœuds en expressions', () => {
    expect(wildcardToRegex('Motor_*.Speed?')).toBe('^Motor_(.*)\\.Speed(.)$')
    expect(compileRegex(wildcardToRegex('Motor_*.Speed')).test('Motor_12.Speed')).toBe(true)
    expect(regexFromName('DB.Tab[3].x')).toBe('^DB\\.Tab\\[3\\]\\.x$')
    expect(regexFromName('Motor_12.Axis[3]', { generalizeDigits: true })).toBe('^Motor_(\\d+)\\.Axis\\[(\\d+)\\]$')
    const node = { path: 'DB.Motors[1]', tag: null }
    const regex = compileRegex(regexFromNode(node))
    expect(
      ['DB.Motors[1].On', 'DB.Motors[1].Axes[0].Pos', 'DB.Motors[10].On', 'DB.Motors[1]'].map((n) => regex.test(n))
    ).toEqual([true, true, false, false])
    expect(regexFromNode({ path: 'DB.Speed', tag: {} })).toBe('^DB\\.Speed$')
    expect(highlightMatch('DB.Motor_12.Speed', compileRegex('Motor_(?<n>\\d+)'))).toEqual({
      before: 'DB.',
      match: 'Motor_12',
      after: '.Speed',
      groups: [
        ['$1', '12'],
        ['$<n>', '12']
      ]
    })
    expect(highlightMatch('x', compileRegex('y'))).toBeNull()
  })
})

// Essai réel (Windows, S7-PLCSIM Advanced installé) : SULFUR_PLCSIM_LIVE=1 npm test
describe.skipIf(process.platform !== 'win32' || !process.env.SULFUR_PLCSIM_LIVE)('API réelle', () => {
  it('crée une instance, lit et écrit sa mémoire, puis la supprime', async () => {
    const { dir: dataDir, cleanup } = await tempDir('plcsim-live')
    const live = new PlcsimManager({
      dataDir,
      scriptSource: fs.readFileSync(path.resolve('src/modules/plcsim/main/bridge.ps1'), 'utf8')
    })
    const name = `SulfurTest_${process.pid}`
    try {
      const status = await live.connect()
      expect(status.info.runtimeAvailable).toBe(true)
      await live.createInstance({ name, cpuType: 'CPU1516' })
      await live.operate(name, 'powerOn')
      expect(live.instance(name).state).toBe('Stop')
      live.addWatch({ instance: name, kind: 'address', address: 'MD10', dataType: 'Real' })
      live.addWatch({ instance: name, kind: 'address', address: 'I1.2', dataType: 'Bool' })
      const [md10, i12] = live.status().watches
      await live.writeWatch(md10.id, 21.5)
      await live.writeWatch(i12.id, true)
      await live.poll()
      expect(live.last.get(md10.id).value).toBe(21.5)
      expect(live.last.get(i12.id).value).toBe(true)
      expect(await errorOf(live.operate(name, 'run'))).toMatch(/TIA Portal/)
      expect((await live.tags(name)).tags).toEqual([])
    } finally {
      await live.operate(name, 'powerOff').catch(() => {})
      await live.operate(name, 'unregister').catch(() => {})
      await live.disconnect()
      await cleanup()
    }
  }, 180_000)
})
