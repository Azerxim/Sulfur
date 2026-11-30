import { execFile, spawn } from 'child_process'
import path from 'path'
import { RPC_ERRORS } from '../shared/constants'
import { t } from '../shared/i18n'

/** Délai laissé au processus pour s'arrêter avant d'être tué (ms). */
const KILL_DELAY = 2000

/** Argument passé à cmd.exe : entre guillemets s'il contient des espaces ou des caractères spéciaux. */
const quoteCmd = (arg) => (/^[\w\-./:=@\\]+$/.test(arg) ? arg : `"${String(arg).replace(/"/g, '""')}"`)

/**
 * Sous Windows, une commande sans extension (`npx`, `uvx`) ou un script `.cmd` / `.bat` passe par
 * cmd.exe ; un exécutable est lancé directement.
 */
export function needsShell(command, platform = process.platform) {
  if (platform !== 'win32') return false
  const ext = path.extname(command).toLowerCase()
  return ext === '' || ext === '.cmd' || ext === '.bat'
}

/** Arrête un processus et ses descendants (taskkill sous Windows, signaux ailleurs). */
export function killTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {
        // déjà arrêté
      }
      resolve()
    }, KILL_DELAY)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
    if (process.platform === 'win32') {
      execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
    } else {
      child.kill('SIGTERM')
    }
  })
}

/**
 * Lance un processus local (commande, arguments, dossier, variables d'environnement ajoutées) ;
 * résout quand il a démarré, rejette avec une erreur traduite s'il ne peut pas être lancé.
 */
export function launch({ command, args = [], cwd, env = {} }) {
  const cmd = String(command ?? '').trim()
  if (!cmd) return Promise.reject(new Error(t('mcp.errors.noCommand')))
  const options = {
    cwd: cwd || undefined,
    env: { ...process.env, ...env },
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  }
  const child = needsShell(cmd)
    ? spawn([cmd, ...args].map(quoteCmd).join(' '), { ...options, shell: true })
    : spawn(cmd, args.map(String), options)
  return new Promise((resolve, reject) => {
    child.once('error', (err) => {
      const message =
        err.code === 'ENOENT'
          ? t('mcp.errors.commandNotFound', { command: cmd })
          : t('mcp.errors.launchFailed', { command: cmd, message: err.message })
      reject(new Error(message, { cause: err }))
    })
    child.once('spawn', () => resolve(child))
  })
}

/**
 * Transport MCP stdio : le serveur est un processus local qui lit les messages JSON-RPC sur son
 * entrée standard et répond sur sa sortie standard, un message par ligne ; sa sortie d'erreur sert
 * de journal. Requêtes du serveur : `ping` reçoit une réponse vide, les autres une erreur « méthode
 * inconnue » (le client n'annonce aucune capacité).
 */
export class StdioTransport {
  child = null
  buffer = ''
  /** id -> { resolve, reject, timer } */
  pending = new Map()

  constructor({
    command,
    args = [],
    cwd,
    env = {},
    onStderr = () => {},
    onClose = () => {},
    onNotification = () => {}
  }) {
    this.options = { command, args, cwd, env }
    this.onStderr = onStderr
    this.onClose = onClose
    this.onNotification = onNotification
  }

  get pid() {
    return this.child?.pid ?? null
  }

  async open() {
    const child = await launch(this.options)
    this.child = child
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => this.onData(chunk))
    child.stderr.setEncoding('utf8')
    let errBuffer = ''
    child.stderr.on('data', (chunk) => {
      errBuffer += chunk
      const lines = errBuffer.split(/\r?\n/)
      errBuffer = lines.pop()
      for (const line of lines) if (line.trim()) this.onStderr(line)
    })
    // Écriture vers un processus déjà arrêté : signalée par la sortie du processus.
    child.stdin.on('error', () => {})
    child.once('exit', (code, signal) => {
      if (errBuffer.trim()) this.onStderr(errBuffer)
      this.child = null
      const error = new Error(t('mcp.errors.processExited', { code: code ?? signal ?? '?' }))
      for (const { reject, timer } of this.pending.values()) {
        clearTimeout(timer)
        reject(error)
      }
      this.pending.clear()
      this.onClose({ code, signal })
    })
  }

  onData(chunk) {
    this.buffer += chunk
    const lines = this.buffer.split('\n')
    this.buffer = lines.pop()
    for (const raw of lines) {
      const line = raw.replace(/\r$/, '').trim()
      if (!line) continue
      let parsed
      try {
        parsed = JSON.parse(line)
      } catch {
        // Ligne qui n'est pas du JSON (message de démarrage écrit sur stdout) : journal.
        this.onStderr(line)
        continue
      }
      for (const message of Array.isArray(parsed) ? parsed : [parsed]) this.onMessage(message)
    }
  }

  onMessage(message) {
    if (!message || typeof message !== 'object') return
    if (message.id !== undefined && message.id !== null && ('result' in message || 'error' in message)) {
      const waiting = this.pending.get(message.id)
      if (!waiting) return
      clearTimeout(waiting.timer)
      this.pending.delete(message.id)
      waiting.resolve(message)
      return
    }
    if (message.method && message.id !== undefined) {
      // Requête du serveur vers le client.
      this.write(
        message.method === 'ping'
          ? { jsonrpc: '2.0', id: message.id, result: {} }
          : {
              jsonrpc: '2.0',
              id: message.id,
              error: { code: RPC_ERRORS.methodNotFound, message: `Method not found: ${message.method}` }
            }
      )
      return
    }
    if (message.method) this.onNotification(message)
  }

  write(message) {
    if (!this.child) throw new Error(t('mcp.errors.processNotRunning'))
    this.child.stdin.write(`${JSON.stringify(message)}\n`)
  }

  /** Envoie un message ; pour une requête, retourne la réponse JSON-RPC (délai `timeout` ms). */
  send(message, timeout) {
    if (message.id === undefined) {
      this.write(message)
      return Promise.resolve(null)
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(message.id)
        const error = new Error(t('mcp.errors.timeout', { timeout }))
        error.name = 'TimeoutError'
        reject(error)
      }, timeout)
      this.pending.set(message.id, { resolve, reject, timer })
      try {
        this.write(message)
      } catch (err) {
        clearTimeout(timer)
        this.pending.delete(message.id)
        reject(err)
      }
    })
  }

  /** Ferme l'entrée standard puis arrête le processus et ses descendants. */
  async close() {
    const child = this.child
    if (!child) return
    try {
      child.stdin.end()
    } catch {
      // flux déjà fermé
    }
    await killTree(child)
  }
}
