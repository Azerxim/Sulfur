// Serveur MCP stdio minimal pour les tests : un message JSON-RPC par ligne sur stdin / stdout,
// journal sur stderr. Outils : `echo` (renvoie ses arguments et la variable SULFUR_TEST), `crash`
// (arrête le processus).
import readline from 'readline'

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`)
process.stderr.write(`fixture started ${process.argv.slice(2).join(' ')}\n`)
// Ligne non JSON sur stdout (bannière de démarrage) : le client doit l'ignorer.
process.stdout.write('banner: not json\n')

const tools = [
  { name: 'echo', description: 'Echo', inputSchema: { type: 'object', properties: { text: { type: 'string' } } } },
  { name: 'crash', description: 'Exit', inputSchema: { type: 'object' } }
]

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line)
  if (m.id === undefined) return
  switch (m.method) {
    case 'initialize':
      return send({
        jsonrpc: '2.0',
        id: m.id,
        result: {
          protocolVersion: m.params.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'fixture', version: '0.1.0' },
          instructions: 'Test server'
        }
      })
    case 'tools/list':
      return send({ jsonrpc: '2.0', id: m.id, result: { tools } })
    case 'tools/call':
      if (m.params.name === 'crash') {
        process.stderr.write('crashing\n')
        process.exit(3)
      }
      return send({
        jsonrpc: '2.0',
        id: m.id,
        result: {
          content: [{ type: 'text', text: `${m.params.arguments.text ?? ''}|${process.env.SULFUR_TEST ?? ''}` }]
        }
      })
    case 'ping':
      return send({ jsonrpc: '2.0', id: m.id, result: {} })
    default:
      return send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } })
  }
})
