// Installeurs de développement : même packaging que dist:*, avec une version de pré-release
// <version>-dev.<AAAAMMJJHHmm>[.g<commit>] injectée par electron-builder (extraMetadata), sans
// modifier package.json. Les fichiers produits dans dist/ portent cette version dans leur nom.
//
// Usage : node scripts/dist-dev.mjs [--win] [--linux] [--mac]
// Sans plateforme, electron-builder construit pour la plateforme courante.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const PLATFORMS = ['--win', '--linux', '--mac']
const args = process.argv.slice(2)
const unknown = args.filter((a) => !PLATFORMS.includes(a))
if (unknown.length) {
  console.error(`Option inconnue : ${unknown.join(' ')} (attendu : ${PLATFORMS.join(', ')})`)
  process.exit(1)
}

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const base = version.split(/[-+]/)[0]

const now = new Date()
const pad = (n) => String(n).padStart(2, '0')
const stamp = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes()].map(pad).join('')

let commit = ''
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore']
  }).trim()
} catch {
  // Pas de dépôt git (archive des sources) : version sans commit.
}

// Préfixe « g » (comme git describe) : un identifiant semver purement numérique ne peut pas
// commencer par 0, un hash abrégé comme 0123abc le pourrait.
const devVersion = `${base}-dev.${stamp}${commit ? `.g${commit}` : ''}`
console.log(`Version de développement : ${devVersion}`)

// shell sous Windows : npm et npx y sont des scripts .cmd.
const run = (cmd, cmdArgs) => {
  const { status } = spawnSync(cmd, cmdArgs, { stdio: 'inherit', shell: process.platform === 'win32' })
  if (status !== 0) process.exit(status ?? 1)
}

run('npm', ['run', 'build'])
run('npx', ['electron-builder', ...args, '--publish', 'never', `-c.extraMetadata.version=${devVersion}`])
