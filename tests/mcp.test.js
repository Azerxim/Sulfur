import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { McpSimServer, validateCatalog } from '@modules/mcp/main/server'
import { McpControlServer } from '@modules/mcp/main/control'
import { McpClient, parseRpcBody } from '@modules/mcp/main/client'
import { endpointUrl, isAllowedOrigin, negotiateVersion } from '@modules/mcp/main/endpoint'
import { createPointsApi } from '@modules/mcp/main/points'
import { createAiControl } from '../src/main/ai-control'
import { createFlowServices, normalizeFlows } from '../src/main/ai-control-flows'
import { FlowRuntime } from '@modules/simulator/main/flows'
import { t } from '@azerxim/sulfur-sdk'
import { fillTemplate } from '@modules/mcp/shared/template'
import { DEFAULT_SERVER_CONFIG, LATEST_PROTOCOL_VERSION } from '@modules/mcp/shared/constants'
import { errorOf, fakeInstances, freePort, sleep } from './helpers'

let server, control, client, port

const start = async (target, extra = {}) => {
  port = await freePort()
  return target.start({ host: '127.0.0.1', port, ...extra })
}
const url = () => `http://127.0.0.1:${port}/mcp`
const connect = (extra = {}) => client.connect({ url: url(), timeout: 2000, ...extra })

/** Requête HTTP brute (en-têtes choisis). */
const post = (body, headers = {}) =>
  fetch(url(), {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  })

beforeEach(() => {
  server = new McpSimServer()
  client = new McpClient()
})

afterEach(async () => {
  await client.disconnect()
  await server.stop()
  await control?.stop()
  control = null
})

describe('Outils du protocole', () => {
  it('remplit les gabarits de réponse', () => {
    expect(fillTemplate('Zone {{zone}} : {{ temp }} °C', { zone: 'A', temp: 21 })).toBe('Zone A : 21 °C')
    expect(fillTemplate('{{args}}|{{absent}}', { a: [1] })).toBe('{"a":[1]}|')
  })

  it('négocie la version et vérifie l’origine', () => {
    expect(negotiateVersion('2025-06-18')).toBe('2025-06-18')
    expect(negotiateVersion('1999-01-01')).toBe(LATEST_PROTOCOL_VERSION)
    expect(isAllowedOrigin(undefined)).toBe(true)
    expect(isAllowedOrigin('http://localhost:5173')).toBe(true)
    expect(isAllowedOrigin('https://evil.example')).toBe(false)
    expect(endpointUrl({ host: '0.0.0.0', port: 3100, path: '/mcp' })).toBe('http://127.0.0.1:3100/mcp')
  })

  it('lit une réponse JSON ou SSE', () => {
    const reply = { jsonrpc: '2.0', id: 3, result: { ok: true } }
    expect(parseRpcBody(JSON.stringify(reply), 'application/json', 3)).toEqual(reply)
    const sse = `event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\n\nevent: message\ndata: ${JSON.stringify(reply)}\n\n`
    expect(parseRpcBody(sse, 'text/event-stream', 3)).toEqual(reply)
    expect(parseRpcBody(sse, 'text/event-stream', 4)).toBeNull()
  })

  it('vérifie le catalogue', () => {
    expect(() => validateCatalog(DEFAULT_SERVER_CONFIG)).not.toThrow()
    const tool = DEFAULT_SERVER_CONFIG.tools[0]
    expect(() => validateCatalog({ tools: [{ ...tool, name: 'bad name' }] })).toThrow('Invalid tool name')
    expect(() => validateCatalog({ tools: [tool, tool] })).toThrow('Duplicate tool')
    expect(() => validateCatalog({ tools: [{ ...tool, inputSchema: '{' }] })).toThrow('Invalid input schema')
    expect(() => validateCatalog({ tools: [{ ...tool, inputSchema: '{"type":"string"}' }] })).toThrow('"object"')
  })
})

describe('Serveur simulé et client MCP', () => {
  it('initialise une session et liste le catalogue', async () => {
    await start(server)
    const status = await connect()
    expect(status).toMatchObject({
      connected: true,
      protocolVersion: LATEST_PROTOCOL_VERSION,
      serverInfo: { name: 'sulfur-mcp-sim' }
    })
    expect(status.tools.map((tool) => tool.name)).toEqual(['get_temperature'])
    expect(status.tools[0].inputSchema.required).toEqual(['zone'])
    expect(status.resources[0].uri).toBe('sulfur://example/readme')
    expect(status.prompts[0].arguments).toEqual([{ name: 'text', required: true }])
    expect(server.status().sessions).toHaveLength(1)
    expect(server.status().sessions[0].clientInfo.name).toBe('sulfur')
  })

  it('appelle les outils, lit les ressources et les prompts', async () => {
    await start(server, {
      tools: [
        ...DEFAULT_SERVER_CONFIG.tools,
        { name: 'state', inputSchema: '', responseType: 'json', response: '{"zone":"{{zone}}","ok":true}' },
        { name: 'broken', inputSchema: '', responseType: 'error', response: 'Capteur {{zone}} absent' }
      ]
    })
    await connect()
    expect(await client.callTool('get_temperature', { zone: 'A' })).toEqual({
      content: [{ type: 'text', text: 'Zone A: 21.5 °C' }]
    })
    expect((await client.callTool('state', { zone: 'B' })).structuredContent).toEqual({ zone: 'B', ok: true })
    expect(await client.callTool('broken', { zone: 'C' })).toMatchObject({
      isError: true,
      content: [{ text: 'Capteur C absent' }]
    })
    expect(await errorOf(client.callTool('missing'))).toMatch(/-32602/)
    expect((await client.readResource('sulfur://example/readme')).contents[0].text).toBe(
      'Resource simulated by Sulfur.'
    )
    expect(await errorOf(client.readResource('sulfur://none'))).toMatch(/-32002/)
    const prompt = await client.getPrompt('summarize', { text: 'abc' })
    expect(prompt.messages[0].content.text).toBe('Summarize this text in three bullet points: abc')
    expect(await errorOf(client.getPrompt('summarize', {}))).toMatch(/Missing arguments: text/)
    expect(await client.ping()).toEqual({})
    expect(server.status().calls).toEqual({ get_temperature: 1, state: 1, broken: 1 })
  })

  it('modifie le catalogue à chaud', async () => {
    await start(server)
    await connect()
    server.setCatalog({ tools: [{ ...DEFAULT_SERVER_CONFIG.tools[0], name: 'other' }] })
    expect((await client.refresh()).tools.map((tool) => tool.name)).toEqual(['other'])
    expect(() => server.setCatalog({ tools: [{ name: '' }] })).toThrow()
  })

  it('exige la session, le jeton et une origine locale', async () => {
    await start(server, { token: 'secret' })
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' }
    expect((await post(ping)).status).toBe(401)
    expect(await errorOf(connect())).toMatch(/401/)
    expect((await post(ping, { authorization: 'Bearer secret' })).status).toBe(400)
    expect((await post(ping, { authorization: 'Bearer secret', 'mcp-session-id': 'nope' })).status).toBe(404)
    expect((await post(ping, { authorization: 'Bearer secret', origin: 'https://evil.example' })).status).toBe(403)
    expect((await post('{', { authorization: 'Bearer secret' })).status).toBe(400)
    await connect({ token: 'secret' })
    expect(client.connected).toBe(true)
    // Session fermée par le client : refusée ensuite.
    const session = client.session.id
    await client.disconnect()
    expect((await post(ping, { authorization: 'Bearer secret', 'mcp-session-id': session })).status).toBe(404)
  })

  it('injecte les défauts', async () => {
    await start(server)
    await connect()
    server.setFaults([{ id: 'f', type: 'exception', params: { code: -32603 }, points: [] }])
    expect(await errorOf(client.callTool('get_temperature', { zone: 'A' }))).toMatch(/-32603/)
    server.setFaults([{ id: 'f', type: 'badStatus', params: { code: 503 }, points: [] }])
    expect(await errorOf(client.ping())).toMatch(/503/)
    server.setFaults([{ id: 'f', type: 'cut', params: {}, points: [] }])
    expect(await errorOf(client.ping())).not.toBe('OK')
    client.config.timeout = 300
    server.setFaults([{ id: 'f', type: 'noResponse', params: {}, points: [] }])
    expect(await errorOf(client.ping())).toMatch(/300 ms/)
    server.setFaults([{ id: 'f', type: 'delay', params: { ms: 150 }, points: [] }])
    client.config.timeout = 2000
    const started = Date.now()
    await client.ping()
    expect(Date.now() - started).toBeGreaterThanOrEqual(140)
    server.setFaults([])
  })

  it('publie ses points', async () => {
    await start(server)
    await connect()
    await client.callTool('get_temperature', { zone: 'A' })
    await sleep(10)
    const api = createPointsApi({ instances: fakeInstances({ server, client }) })
    expect(api.points().map((p) => p.id)).toEqual([
      'server:requests',
      'server:sessions',
      'server:toolCalls',
      'client:connected',
      'client:latency'
    ])
    const values = api.read(['server:sessions', 'server:toolCalls', 'client:connected'])
    expect(values).toEqual({ 'server:sessions': 1, 'server:toolCalls': 1, 'client:connected': true })
    expect(api.read(['client:latency'])['client:latency']).toBeGreaterThanOrEqual(0)
    expect(api.faultTypes().map((f) => f.type)).toEqual(['delay', 'noResponse', 'cut', 'exception', 'badStatus'])
  })
})

describe('Serveur de pilotage', () => {
  /** Module factice publiant deux points, l'un modifiable ; `faults` : défauts reçus. */
  function fakePeers() {
    const values = { 'srv:speed': 10, 'srv:state': 'run' }
    const api = {
      name: 'Demo',
      faults: [],
      points: () => [
        { id: 'srv:speed', group: 'server', name: 'speed', dataType: 'Double', numeric: true, writable: true },
        { id: 'srv:state', group: 'server', name: 'state', dataType: 'String', numeric: false, writable: false }
      ],
      read: (ids) => Object.fromEntries(ids.map((id) => [id, values[id]])),
      write: async (id, value) => {
        if (id !== 'srv:speed') throw new Error(`Read-only point: ${id}`)
        values[id] = value
      },
      faultTypes: () => [
        { type: 'delay' },
        {
          type: 'exception',
          codes: [
            { value: 2, label: '2' },
            { value: 4, label: '4' }
          ],
          points: true
        }
      ],
      setFaults(faults) {
        api.faults = faults
      }
    }
    const peers = () => [{ id: 'demo', api }]
    peers.api = api
    return peers
  }

  const call = async (name, args = {}) => {
    const result = await client.callTool(name, args)
    return result.isError ? { error: result.content[0].text } : result.structuredContent
  }

  it('liste, lit et écrit les points des modules', async () => {
    control = new McpControlServer({ peers: fakePeers() })
    await start(control, { allowFaults: false })
    const status = await connect()
    expect(status.instructions).toMatch(/list_points/)
    expect(status.tools.map((tool) => tool.name)).toEqual(['list_modules', 'list_points', 'read_points', 'write_point'])
    expect(await call('list_modules')).toEqual({
      modules: [
        {
          id: 'demo',
          name: 'Demo',
          points: 2,
          faultTypes: [{ type: 'delay' }, { type: 'exception', codes: [2, 4], points: true }]
        }
      ]
    })
    expect((await call('list_points', { writable: true })).points.map((p) => p.key)).toEqual(['demo/srv:speed'])
    expect((await call('list_points', { search: 'STATE' })).total).toBe(1)
    expect(await call('list_points', { module: 'nope' })).toEqual({
      error: 'Unknown module or module without points: nope'
    })
    expect(await call('read_points', { keys: ['demo/srv:speed', 'demo/srv:none'] })).toEqual({
      values: { 'demo/srv:speed': 10, 'demo/srv:none': null }
    })
    expect(await call('write_point', { key: 'demo/srv:speed', value: 42 })).toEqual({
      key: 'demo/srv:speed',
      value: 42
    })
    expect((await call('write_point', { key: 'demo/srv:state', value: 'x' })).error).toMatch(/Read-only/)
    expect((await call('read_points', { keys: [] })).error).toMatch(/at least one/)
  })

  it('n’offre pas l’écriture si elle est interdite', async () => {
    control = new McpControlServer({ peers: fakePeers() })
    await start(control, { allowWrite: false, allowFaults: false })
    const status = await connect()
    expect(status.tools.map((tool) => tool.name)).not.toContain('write_point')
    expect(await errorOf(client.callTool('write_point', { key: 'demo/srv:speed', value: 1 }))).toMatch(/-32602/)
    await control.setSettings({ allowWrite: true })
    expect((await client.refresh()).tools.map((tool) => tool.name)).toContain('write_point')
  })

  it('gère instances, configuration, modules et mises à jour selon les réglages', async () => {
    const calls = []
    const record =
      (name, result) =>
      (...args) => {
        calls.push([name, ...args])
        return result
      }
    control = new McpControlServer({ peers: fakePeers() })
    control.services = {
      instances: {
        list: record('list', [{ module: 'demo', id: 'server-1', role: 'server', name: 'S1', running: false }]),
        roles: record('roles', [{ role: 'server', label: 'Server', startable: true }]),
        create: record('create', { id: 'server-2', role: 'server', name: 'S2' }),
        rename: record('rename', {}),
        remove: record('remove', { removed: 'server-1' }),
        getConfig: record('getConfig', { sections: { server: { port: 502 } } }),
        setConfig: record('setConfig', { section: 'server', value: { port: 1502 } }),
        start: record('start', { running: true }),
        stop: record('stop', { running: false })
      },
      config: { export: record('export', { bundle: { format: 'sulfur-config' } }), import: record('import', {}) },
      modules: { list: record('modules', []), setEnabled: record('setEnabled', { module: 'demo', enabled: false }) },
      updates: {
        state: record('state', { status: 'idle' }),
        check: record('check', {}),
        download: record('download', {}),
        install: record('install', {})
      }
    }
    await start(control, { allowFaults: false, allowWrite: false })
    const names = async () => (await client.refresh()).tools.map((tool) => tool.name)
    await connect()
    expect(await names()).not.toContain('list_instances')
    expect(await names()).not.toContain('install_update')

    await control.setSettings({ allowManage: true })
    expect(await names()).toEqual(expect.arrayContaining(['list_instances', 'start_instance', 'import_config']))
    expect(await names()).not.toContain('set_module_enabled')
    expect(await call('list_instances', { module: 'demo' })).toEqual({
      instances: [{ module: 'demo', id: 'server-1', role: 'server', name: 'S1', running: false }],
      roles: { demo: [{ role: 'server', label: 'Server', startable: true }] }
    })
    expect(await call('start_instance', { module: 'demo', instance: 'server-1' })).toEqual({
      status: { running: true }
    })
    await call('set_instance_config', { module: 'demo', instance: 'server-1', config: { port: 1502 } })
    await call('set_instance_config', { module: 'demo', instance: 'server-1', config: [], merge: false })
    expect(calls.filter(([name]) => name === 'setConfig')).toEqual([
      ['setConfig', 'demo', 'server-1', undefined, { port: 1502 }, true],
      ['setConfig', 'demo', 'server-1', undefined, [], false]
    ])
    expect((await call('export_config')).bundle.format).toBe('sulfur-config')

    await control.setSettings({ allowAdmin: true })
    expect(await call('set_module_enabled', { module: 'demo', enabled: false })).toEqual({
      module: 'demo',
      enabled: false
    })
    expect(calls).toContainEqual(['setEnabled', 'demo', false])
    expect(await call('get_update_status')).toEqual({ status: 'idle' })
  })

  it('propose les outils des flux selon les réglages', async () => {
    const calls = []
    control = new McpControlServer({ peers: fakePeers() })
    control.services = {
      flows: {
        nodeTypes: () => [{ type: 'inject' }],
        get: () => ({ flows: [], faults: [], running: false, upToDate: true }),
        set: (flows, faults, options) => {
          calls.push(['set', flows, faults, options])
          return { flows, faults: [] }
        },
        deploy: () => ({ running: true, errors: [] }),
        stop: () => ({ running: false }),
        restart: () => ({ running: true }),
        trigger: (node) => ({ triggered: node }),
        debug: (after, limit) => ({ messages: [], after, limit })
      }
    }
    await start(control, { allowFaults: false, allowWrite: false })
    const names = async () => (await client.refresh()).tools.map((tool) => tool.name)
    await connect()
    expect(await names()).not.toContain('deploy_flows')
    await control.setSettings({ allowFlows: true })
    expect(await names()).toEqual(expect.arrayContaining(['get_flows', 'set_flows', 'deploy_flows', 'get_flow_debug']))
    await call('set_flows', { flows: [{ name: 'A' }] })
    await control.setSettings({ allowFlowCode: true })
    await call('set_flows', { flows: [], faults: [] })
    expect(calls).toEqual([
      ['set', [{ name: 'A' }], undefined, { allowCode: false }],
      ['set', [], [], { allowCode: true }]
    ])
    expect(await call('trigger_flow_node', { node: 'n-1' })).toEqual({ triggered: 'n-1' })
    expect(await call('get_flow_debug', { after: 3 })).toEqual({ messages: [], after: 3 })
  })

  it('injecte, liste et retire des défauts', async () => {
    const peers = fakePeers()
    const changes = []
    control = new McpControlServer({ peers, onFaults: (faults) => changes.push(faults.length) })
    await start(control)
    const status = await connect()
    expect(status.tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(['list_faults', 'inject_fault', 'clear_faults'])
    )

    const fault = await call('inject_fault', {
      module: 'demo',
      type: 'exception',
      params: { code: '4' },
      points: ['demo/srv:speed']
    })
    expect(fault).toMatchObject({
      id: 'mcp-1',
      module: 'demo',
      type: 'exception',
      params: { code: 4, scope: 'all' },
      points: ['demo/srv:speed'],
      until: null
    })
    // Le module reçoit des identifiants de points locaux.
    expect(peers.api.faults).toEqual([
      { id: 'mcp-1', type: 'exception', params: { code: 4, scope: 'all' }, points: ['srv:speed'] }
    ])
    expect((await call('inject_fault', { module: 'demo', type: 'delay' })).params).toEqual({ ms: 500 })
    expect((await call('list_faults')).faults.map((f) => f.id)).toEqual(['mcp-1', 'mcp-2'])

    expect((await call('inject_fault', { module: 'demo', type: 'cut' })).error).toMatch(
      /not supported.*delay, exception/
    )
    expect((await call('inject_fault', { module: 'demo', type: 'exception', params: { code: 9 } })).error).toMatch(
      /Invalid code 9.*2, 4/
    )
    expect((await call('inject_fault', { module: 'demo', type: 'delay', points: ['demo/srv:speed'] })).error).toMatch(
      /cannot target/
    )
    expect((await call('inject_fault', { module: 'demo', type: 'exception', points: ['other/x'] })).error).toMatch(
      /does not belong/
    )

    expect(await call('clear_faults', { id: 'mcp-1' })).toEqual({ cleared: ['mcp-1'] })
    expect(peers.api.faults.map((f) => f.id)).toEqual(['mcp-2'])
    expect((await call('clear_faults', { id: 'mcp-1' })).error).toMatch(/Unknown fault/)

    // Défaut à durée limitée, retiré tout seul.
    await call('inject_fault', { module: 'demo', type: 'delay', duration: 0.2 })
    expect(peers.api.faults).toHaveLength(2)
    await sleep(350)
    expect(peers.api.faults.map((f) => f.id)).toEqual(['mcp-2'])

    // Interdire les défauts retire ceux en cours et masque les outils.
    await control.setSettings({ allowFaults: false })
    expect(peers.api.faults).toEqual([])
    expect((await client.refresh()).tools.map((tool) => tool.name)).not.toContain('inject_fault')
    expect(changes.length).toBeGreaterThan(0)
  })

  it('retire ses défauts à l’arrêt', async () => {
    const peers = fakePeers()
    control = new McpControlServer({ peers })
    await start(control)
    await connect()
    await call('inject_fault', { module: 'demo', type: 'delay', params: { ms: 100 } })
    expect(peers.api.faults).toHaveLength(1)
    await client.disconnect()
    await control.stop()
    expect(peers.api.faults).toEqual([])
    expect(control.activeFaults()).toEqual([])
  })
})

describe('Pilotage IA de l’application', () => {
  /** Contexte factice : configuration en mémoire, événements relevés. */
  function fakeContext() {
    let config = {}
    const events = []
    return {
      events,
      config: () => config,
      setConfig: (section, value) => (config = { ...config, [section]: value }),
      emit: (event, payload) => events.push([event, payload]),
      peers: () => [],
      log: () => {}
    }
  }

  it('démarre, redémarre et arrête le serveur selon les réglages', async () => {
    const ctx = fakeContext()
    const service = createAiControl(ctx)
    control = service.control
    port = await freePort()
    expect(service.state()).toMatchObject({ settings: { enabled: false, port: 3200 }, status: { running: false } })

    let state = await service.setSettings({ enabled: true, port })
    expect(state.status).toMatchObject({ running: true, endpoint: `http://127.0.0.1:${port}/mcp` })
    expect(ctx.config().settings).toMatchObject({ enabled: true, port })
    await connect()

    // Réglage à chaud : la session reste ouverte.
    await service.setSettings({ allowWrite: false })
    expect((await client.refresh()).tools.map((tool) => tool.name)).not.toContain('write_point')

    // Nouvelle adresse : le serveur redémarre, l'ancienne session est perdue.
    state = await service.setSettings({ path: '/sulfur' })
    expect(state.status.endpoint).toBe(`http://127.0.0.1:${port}/sulfur`)
    expect(await errorOf(client.ping())).not.toBe('OK')
    client.session = null

    state = await service.setSettings({ enabled: false })
    expect(state.status.running).toBe(false)
    expect(ctx.events.some(([event]) => event === 'status')).toBe(true)
  })

  it('désactive le pilotage si le port est occupé', async () => {
    await start(server)
    const ctx = fakeContext()
    const service = createAiControl(ctx)
    control = service.control
    expect(await errorOf(service.setSettings({ enabled: true, port }))).toMatch(/already in use/)
    expect(service.state()).toMatchObject({ settings: { enabled: false }, status: { running: false } })
    expect(service.state().error).toMatch(/already in use/)
  })
})

describe('Pilotage IA : flux du simulateur', () => {
  /** Hôte factice : configuration du simulateur et canaux `simulator:flows:*` d'un vrai FlowRuntime. */
  function setup(initial = {}) {
    let config = initial
    const written = []
    const runtime = new FlowRuntime({
      engine: {
        read: () => ({}),
        write: (key, value) => written.push([key, value]),
        releaseFlowFaults: async () => {}
      },
      faults: () => config.faults ?? []
    })
    const channels = {
      'simulator:flows:state': () => runtime.state(),
      'simulator:flows:deploy': (flows) => runtime.deploy(flows),
      'simulator:flows:stop': () => runtime.stop(),
      'simulator:flows:restart': () => runtime.restart(),
      'simulator:flows:inject': (id) => runtime.inject(id),
      'simulator:flows:nodeStatus': () => runtime.nodeStatuses(),
      'simulator:flows:debug': () => runtime.debugLog
    }
    const host = {
      active: new Set(['simulator']),
      configs: new Map([['simulator', { get: () => config }]]),
      hasChannel: (channel) => channel in channels,
      call: async (channel, ...args) => channels[channel](...args)
    }
    const transfer = { setSection: (id, section, value) => (config = { ...config, [section]: value }) }
    return { flows: createFlowServices({ host, transfer }), runtime, written, config: () => config }
  }

  it('vérifie et complète les flux reçus', () => {
    const [flow] = normalizeFlows([
      {
        name: 'A',
        nodes: [
          { id: 'n1', type: 'inject' },
          { id: 'n2', type: 'write', config: { point: 'demo/srv:speed', source: 'fixed', value: 5 } }
        ],
        wires: [{ source: 'n1', target: 'n2' }]
      }
    ])
    expect(flow.id).toBeTruthy()
    expect(flow.nodes[0]).toMatchObject({ id: 'n1', x: 40, y: 60, config: { payloadType: 'number', once: false } })
    expect(flow.nodes[1]).toMatchObject({ x: 240, config: { point: 'demo/srv:speed', source: 'fixed', value: 5 } })
    expect(flow.wires).toEqual([{ id: expect.any(String), source: 'n1', port: 0, target: 'n2' }])

    const error = (list, options) => {
      try {
        normalizeFlows(list, options)
        return 'OK'
      } catch (err) {
        return err.message
      }
    }
    expect(error([{ nodes: [{ type: 'teleport' }] }])).toBe(t('aiControl.errors.unknownNodeType', { type: 'teleport' }))
    expect(error([{ nodes: [{ id: 'x', type: 'inject' }] }, { nodes: [{ id: 'x', type: 'debug' }] }])).toBe(
      t('aiControl.errors.duplicateId', { id: 'x' })
    )
    // Un déclencheur n'a pas d'entrée, un nœud debug pas de sortie.
    const pair = [
      { id: 'a', type: 'debug' },
      { id: 'b', type: 'inject' }
    ]
    expect(error([{ id: 'f', nodes: pair, wires: [{ source: 'a', target: 'b' }] }])).toMatch(/a → b/)
    expect(error([{ nodes: [{ id: 'k', type: 'fault', config: { fault: 'nope' } }] }])).toBe(
      t('aiControl.errors.unknownFlowFault', { node: 'k', fault: 'nope' })
    )
    const code = [{ nodes: [{ id: 'fn', type: 'function', config: { code: 'return null' } }] }]
    expect(error(code)).toBe(t('aiControl.errors.flowCode', { node: 'fn' }))
    expect(error(code, { allowCode: true })).toBe('OK')
    expect(error(code, { existingCode: new Map([['fn', 'return null']]) })).toBe('OK')
  })

  it('enregistre, déploie et pilote les flux', async () => {
    const { flows, written, config, runtime } = setup({ flows: [] })
    const saved = flows.set(
      [
        {
          id: 'flow-1',
          nodes: [
            { id: 'go', type: 'inject', config: { payloadType: 'number', payload: '7' } },
            { id: 'w', type: 'write', config: { point: 'demo/srv:speed' } },
            { id: 'k', type: 'fault', config: { fault: 'f1' } },
            { id: 'd', type: 'debug' }
          ],
          wires: [
            { source: 'go', target: 'w' },
            { source: 'w', target: 'd' }
          ]
        }
      ],
      [{ id: 'f1', module: 'demo', type: 'delay', params: { ms: 10 }, points: ['demo/srv:speed'] }]
    )
    expect(config().faults).toEqual([
      { id: 'f1', name: 'delay', module: 'demo', type: 'delay', params: { ms: 10 }, points: ['srv:speed'], duration: 0 }
    ])
    expect(config().flows).toEqual(saved.flows)
    expect(await flows.get()).toMatchObject({ running: false, upToDate: false })

    expect(await flows.deploy()).toMatchObject({ running: true, flows: 1, errors: [] })
    expect(await flows.get()).toMatchObject({ running: true, upToDate: true })
    await flows.trigger('go')
    await sleep(50)
    expect(written).toEqual([['demo/srv:speed', 7]])
    const debug = await flows.debug()
    expect(debug.messages.map((m) => m.value)).toEqual([7])
    expect((await flows.debug(debug.lastId)).messages).toEqual([])

    expect(await flows.stop()).toMatchObject({ running: false })
    await runtime.dispose()
  })

  it('refuse les flux quand le simulateur est désactivé', async () => {
    const { flows } = setup()
    const off = createFlowServices({
      host: { active: new Set(), configs: new Map(), hasChannel: () => false },
      transfer: {}
    })
    await expect(off.get()).rejects.toThrow(t('aiControl.errors.noSimulator'))
    expect(() => off.set([])).toThrow(t('aiControl.errors.noSimulator'))
    expect(flows.nodeTypes().find((n) => n.type === 'switch')).toMatchObject({ inputs: 1, outputs: 'one per rule' })
  })
})
