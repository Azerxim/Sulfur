import fs from 'fs/promises'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { McpClient } from '@modules/mcp/main/client'
import { needsShell } from '@modules/mcp/main/stdio'
import { createMcpServers, discoverServers, fromClientDefinition, normalizeServer } from '../src/main/mcp-servers'
import { errorOf, sleep, tempDir } from './helpers'

const FIXTURE = path.resolve('tests/fixtures/mcp-stdio-server.mjs')
/** Serveur stdio de test lancé avec Node (exécutable, sans passer par un shell). */
const fixture = (extra = {}) => ({
  transport: 'stdio',
  command: process.execPath,
  args: [FIXTURE, '--demo'],
  env: { SULFUR_TEST: 'ok' },
  timeout: 10000,
  ...extra
})

/** Contexte factice : configuration en mémoire, événements relevés. */
function fakeContext(config = {}) {
  const events = []
  return {
    events,
    config: () => config,
    setConfig: (section, value) => (config = { ...config, [section]: value }),
    emit: (event, payload) => events.push([event, payload]),
    log: () => {}
  }
}

const cleanups = []
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()()
})

describe('Transport stdio', () => {
  it('passe par cmd.exe seulement pour les commandes sans extension et les scripts sous Windows', () => {
    expect(needsShell('npx', 'win32')).toBe(true)
    expect(needsShell('C:\\tools\\run.cmd', 'win32')).toBe(true)
    expect(needsShell('C:\\Program Files\\TiaMcp\\TiaMcp.exe', 'win32')).toBe(false)
    expect(needsShell('npx', 'linux')).toBe(false)
  })

  it('lance le serveur, appelle ses outils et relève sa sortie d’erreur', async () => {
    const stderr = []
    const client = new McpClient({ onStderr: (line) => stderr.push(line) })
    cleanups.push(() => client.disconnect())
    const status = await client.connect(fixture())
    expect(status).toMatchObject({
      connected: true,
      transport: 'stdio',
      serverInfo: { name: 'fixture' },
      instructions: 'Test server'
    })
    expect(status.pid).toBeGreaterThan(0)
    expect(status.tools.map((tool) => tool.name)).toEqual(['echo', 'crash'])
    expect(await client.callTool('echo', { text: 'hello' })).toEqual({ content: [{ type: 'text', text: 'hello|ok' }] })
    expect(await client.ping()).toEqual({})
    expect(stderr).toContain('fixture started --demo')
    expect(stderr).toContain('banner: not json')
    await client.disconnect()
    expect(client.connected).toBe(false)
  })

  it('signale l’arrêt inattendu du processus', async () => {
    const closed = []
    const client = new McpClient({ onClose: (info) => closed.push(info) })
    cleanups.push(() => client.disconnect())
    await client.connect(fixture())
    expect(await errorOf(client.callTool('crash'))).toMatch(/exited \(code 3\)/)
    await sleep(50)
    expect(client.connected).toBe(false)
    expect(closed).toEqual([{ code: 3, signal: null }])
  })

  it('signale une commande introuvable', async () => {
    const client = new McpClient()
    expect(await errorOf(client.connect(fixture({ command: path.join(process.cwd(), 'absent-mcp.exe') })))).toMatch(
      /Command not found/
    )
    expect(client.connected).toBe(false)
  })
})

describe('Serveurs MCP installés', () => {
  it('vérifie la configuration', () => {
    expect(normalizeServer({ name: ' Tia ', command: 'C:\\TiaMcp.exe', args: 'a\n\nb' })).toMatchObject({
      name: 'Tia',
      transport: 'stdio',
      args: ['a', 'b'],
      launch: false,
      timeout: 30000
    })
    expect(() => normalizeServer({ name: '' })).toThrow('Give the server a name')
    expect(() => normalizeServer({ name: 'x', transport: 'stdio' })).toThrow('Give the command')
    expect(() => normalizeServer({ name: 'x', transport: 'http', url: 'ftp://x' })).toThrow('Invalid URL')
    expect(() => normalizeServer({ name: 'x', transport: 'http', url: 'http://h/mcp', launch: true })).toThrow(
      'Give the command'
    )
  })

  it('enregistre, démarre, appelle, arrête et supprime un serveur', async () => {
    const ctx = fakeContext()
    const servers = createMcpServers(ctx)
    cleanups.push(() => servers.dispose())
    const { server } = servers.save({ name: 'Fixture', ...fixture() })
    expect(await errorOf(() => servers.save({ name: 'fixture', ...fixture() }))).toMatch(/already named/)
    expect(servers.state().servers).toMatchObject([{ id: server.id, state: 'stopped' }])

    const started = await servers.start(server.id)
    expect(started).toMatchObject({ state: 'running', client: { connected: true, serverInfo: { name: 'fixture' } } })
    expect(await errorOf(servers.start(server.id))).toMatch(/already running/)
    expect(await servers.callTool(server.id, 'echo', { text: 'x' })).toEqual({
      content: [{ type: 'text', text: 'x|ok' }]
    })
    expect(servers.logs(server.id).map((l) => l.message)).toEqual(
      expect.arrayContaining(['fixture started --demo', 'Connected to fixture 0.1.0 · 2 tool(s)'])
    )
    expect(servers.history(server.id).map((e) => e.method)).toContain('tools/call')

    // Arrêt du processus : le serveur passe en erreur.
    await errorOf(servers.callTool(server.id, 'crash'))
    await sleep(150)
    expect(servers.state().servers[0]).toMatchObject({ state: 'error', error: 'The server process exited (code 3)' })

    await servers.restart(server.id)
    expect(servers.state().servers[0].state).toBe('running')
    await servers.stop(server.id)
    expect(servers.state().servers[0]).toMatchObject({ state: 'stopped', client: { connected: false } })
    expect(await errorOf(servers.callTool(server.id, 'echo'))).toMatch(/not running/)

    await servers.remove(server.id)
    expect(servers.state().servers).toEqual([])
    expect(ctx.config().servers).toEqual([])
  })

  it('démarre les serveurs à démarrage automatique', async () => {
    const ctx = fakeContext({ servers: [normalizeServer({ name: 'Auto', autoStart: true, ...fixture() })] })
    const servers = createMcpServers(ctx)
    cleanups.push(() => servers.dispose())
    await servers.resume()
    expect(servers.state().servers[0].state).toBe('running')
    await servers.dispose()
    expect(servers.state().servers[0].state).toBe('stopped')
  })

  it('découvre et importe les serveurs des clients IA', async () => {
    const tmp = await tempDir('mcp-clients')
    cleanups.push(tmp.cleanup)
    const claude = path.join(tmp.dir, '.claude.json')
    const vscode = path.join(tmp.dir, 'mcp.json')
    await fs.writeFile(
      claude,
      JSON.stringify({
        mcpServers: { 'tia-portal': { type: 'stdio', command: 'C:\\Program Files\\TiaMcp\\TiaMcp.exe', args: [] } }
      })
    )
    await fs.writeFile(
      vscode,
      JSON.stringify({
        servers: { remote: { type: 'http', url: 'http://127.0.0.1:9000/mcp', headers: { Authorization: 'Bearer s3' } } }
      })
    )
    const files = [
      { source: 'Claude Code', file: claude, read: (j) => j.mcpServers },
      { source: 'VS Code', file: vscode, read: (j) => j.servers },
      { source: 'Cursor', file: path.join(tmp.dir, 'absent.json'), read: (j) => j.mcpServers }
    ]
    const found = discoverServers(files)
    expect(found).toMatchObject([
      {
        source: 'Claude Code',
        name: 'tia-portal',
        transport: 'stdio',
        command: 'C:\\Program Files\\TiaMcp\\TiaMcp.exe'
      },
      { source: 'VS Code', name: 'remote', transport: 'http', url: 'http://127.0.0.1:9000/mcp', token: 's3' }
    ])
    expect(fromClientDefinition('x', null)).toBeNull()

    const servers = createMcpServers(fakeContext())
    const { added } = servers.import(servers.discover(files))
    expect(added).toHaveLength(2)
    expect(servers.discover(files).every((s) => s.imported)).toBe(true)
    expect(servers.import(found).added).toEqual([])
  })
})
