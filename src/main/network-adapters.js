import { spawn as spawnProcess } from 'child_process'
import path from 'path'
import { t } from '@azerxim/sulfur-sdk'
import { normalizeAdapterConfig } from '@shared/network'

/**
 * Cartes réseau de Windows (page Informations) : lecture de leur configuration IPv4 et modification
 * (activation, DHCP ou adresses fixes, passerelle, DNS) par les cmdlets NetTCPIP / NetAdapter de
 * PowerShell. La modification demande que Sulfur soit lancé en administrateur.
 */

/** Délai d'un script (une carte réactivée peut mettre quelques secondes à reprendre). */
const TIMEOUT = 60_000

const powershellPath = () =>
  path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

/** Texte PowerShell entre apostrophes (les apostrophes sont doublées). */
const psString = (value) => `'${String(value).replace(/'/g, "''")}'`

const PREAMBLE = `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$elevated = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
`

/** Script de lecture : { elevated, adapters: [...] }. */
export const LIST_SCRIPT = `${PREAMBLE}
# Cartes « Not Present » : matériel retiré dont Windows garde la trace, non configurables.
$adapters = @(Get-NetAdapter | Where-Object { [string]$_.Status -ne 'Not Present' } | Sort-Object Name | ForEach-Object {
  $a = $_
  $i = [int]$a.ifIndex
  $ipif = Get-NetIPInterface -InterfaceIndex $i -AddressFamily IPv4 -ErrorAction SilentlyContinue
  $addresses = @(Get-NetIPAddress -InterfaceIndex $i -AddressFamily IPv4 -ErrorAction SilentlyContinue | ForEach-Object {
    [ordered]@{ address = $_.IPAddress; prefix = [int]$_.PrefixLength; origin = [string]$_.PrefixOrigin }
  })
  $gateways = @(Get-NetRoute -InterfaceIndex $i -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | ForEach-Object { $_.NextHop } | Select-Object -Unique)
  $dnsServers = @(Get-DnsClientServerAddress -InterfaceIndex $i -AddressFamily IPv4 -ErrorAction SilentlyContinue | ForEach-Object { $_.ServerAddresses } | Where-Object { $_ })
  $static = $null
  try { $static = (Get-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\$($a.InterfaceGuid)" -Name NameServer).NameServer } catch {}
  [ordered]@{
    index = $i
    name = $a.Name
    description = $a.InterfaceDescription
    mac = $a.MacAddress
    status = [string]$a.Status
    enabled = ([string]$a.Status -ne 'Disabled')
    linkSpeed = [string]$a.LinkSpeed
    dhcp = if ($ipif) { [string]$ipif.Dhcp -eq 'Enabled' } else { $null }
    addresses = $addresses
    gateways = $gateways
    dnsServers = $dnsServers
    dnsAuto = -not $static
  }
})
[ordered]@{ elevated = $elevated; adapters = $adapters } | ConvertTo-Json -Depth 6 -Compress
`

/** Script qui applique des paramètres validés (`normalizeAdapterConfig`) : { ok } ou { ok: false, error }. */
export function applyScript(config) {
  const lines = [
    PREAMBLE,
    `try {`,
    `if (-not $elevated) { @{ ok = $false; code = 'notElevated' } | ConvertTo-Json -Compress; return }`,
    `$i = ${Number(config.index)}`,
    `$adapter = Get-NetAdapter -InterfaceIndex $i`
  ]
  if (!config.enabled) {
    lines.push(`if ([string]$adapter.Status -ne 'Disabled') { $adapter | Disable-NetAdapter -Confirm:$false }`)
  } else {
    lines.push(
      `if ([string]$adapter.Status -eq 'Disabled') {`,
      `  $adapter | Enable-NetAdapter -Confirm:$false`,
      `  $deadline = (Get-Date).AddSeconds(20)`,
      `  while (-not (Get-NetIPInterface -InterfaceIndex $i -AddressFamily IPv4 -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 300 }`,
      `}`
    )
    if (config.dhcp) {
      lines.push(
        `Remove-NetRoute -InterfaceIndex $i -DestinationPrefix '0.0.0.0/0' -Confirm:$false -ErrorAction SilentlyContinue`,
        `Get-NetIPAddress -InterfaceIndex $i -AddressFamily IPv4 -PrefixOrigin Manual -ErrorAction SilentlyContinue | Remove-NetIPAddress -Confirm:$false`,
        `Set-NetIPInterface -InterfaceIndex $i -AddressFamily IPv4 -Dhcp Enabled`
      )
    } else {
      const want = config.addresses.map((a) => `@{ a = ${psString(a.address)}; p = ${Number(a.prefix)} }`).join(', ')
      lines.push(
        `Set-NetIPInterface -InterfaceIndex $i -AddressFamily IPv4 -Dhcp Disabled`,
        `$want = @(${want})`,
        // Adresses à retirer : celles qui ne sont pas demandées, et celles reçues du DHCP ou automatiques.
        `foreach ($h in @(Get-NetIPAddress -InterfaceIndex $i -AddressFamily IPv4 -ErrorAction SilentlyContinue)) {`,
        `  $keep = ([string]$h.PrefixOrigin -eq 'Manual') -and @($want | Where-Object { $_.a -eq $h.IPAddress -and $_.p -eq [int]$h.PrefixLength }).Count`,
        `  if (-not $keep) { $h | Remove-NetIPAddress -Confirm:$false }`,
        `}`,
        `foreach ($w in $want) {`,
        `  if (-not (Get-NetIPAddress -InterfaceIndex $i -AddressFamily IPv4 -IPAddress $w.a -ErrorAction SilentlyContinue)) {`,
        `    New-NetIPAddress -InterfaceIndex $i -AddressFamily IPv4 -IPAddress $w.a -PrefixLength $w.p | Out-Null`,
        `  }`,
        `}`,
        `$gw = ${psString(config.gateway)}`,
        `$hops = @(Get-NetRoute -InterfaceIndex $i -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | ForEach-Object { $_.NextHop } | Select-Object -Unique)`,
        `if (-not (($gw -and $hops.Count -eq 1 -and $hops[0] -eq $gw) -or (-not $gw -and $hops.Count -eq 0))) {`,
        `  Remove-NetRoute -InterfaceIndex $i -DestinationPrefix '0.0.0.0/0' -Confirm:$false -ErrorAction SilentlyContinue`,
        `  if ($gw) { New-NetRoute -InterfaceIndex $i -DestinationPrefix '0.0.0.0/0' -NextHop $gw | Out-Null }`,
        `}`
      )
    }
    lines.push(
      config.dnsAuto || !config.dns.length
        ? `Set-DnsClientServerAddress -InterfaceIndex $i -ResetServerAddresses`
        : `Set-DnsClientServerAddress -InterfaceIndex $i -ServerAddresses @(${config.dns.map(psString).join(', ')})`
    )
  }
  lines.push(
    `@{ ok = $true } | ConvertTo-Json -Compress`,
    `} catch {`,
    `@{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress`,
    `}`
  )
  return lines.join('\n')
}

/** Exécute un script PowerShell et renvoie l'objet JSON écrit sur sa dernière ligne. */
export function runPowerShell(script, { spawn = spawnProcess, command = powershellPath(), timeout = TIMEOUT } = {}) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64')
    const child = spawn(
      command,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error(t('info.errors.timeout')))
    }, timeout)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(new Error(t('info.errors.powershell', { message: err.message })))
    })
    child.on('close', () => {
      clearTimeout(timer)
      const line = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith('{') || l.startsWith('['))
        .pop()
      try {
        if (!line) throw new Error(stderr.trim() || stdout.trim() || 'no output')
        resolve(JSON.parse(line))
      } catch (err) {
        reject(new Error(t('info.errors.powershell', { message: err.message })))
      }
    })
  })
}

/**
 * ConvertTo-Json de PowerShell 5.1 : un tableau d'un seul élément peut devenir l'élément seul, un
 * tableau vide un objet vide.
 */
const asArray = (value) =>
  value === null || value === undefined
    ? []
    : Array.isArray(value)
      ? value
      : typeof value === 'object' && !Object.keys(value).length
        ? []
        : [value]

/** Cartes réseau de ce PC : { supported, elevated, adapters }. */
export async function listAdapters({ platform = process.platform, run = runPowerShell } = {}) {
  if (platform !== 'win32') return { supported: false, elevated: false, adapters: [] }
  const result = await run(LIST_SCRIPT)
  return {
    supported: true,
    elevated: !!result?.elevated,
    adapters: asArray(result?.adapters).map((a) => ({
      ...a,
      addresses: asArray(a.addresses),
      gateways: asArray(a.gateways),
      dnsServers: asArray(a.dnsServers)
    }))
  }
}

/** Applique les paramètres d'une carte (voir `normalizeAdapterConfig`) ; renvoie les cartes relues. */
export async function configureAdapter(config, { platform = process.platform, run = runPowerShell } = {}) {
  if (platform !== 'win32') throw new Error(t('info.errors.notSupported'))
  const normalized = normalizeAdapterConfig(config)
  const result = await run(applyScript(normalized))
  if (result?.code === 'notElevated') throw new Error(t('info.errors.notElevated'))
  if (!result?.ok) throw new Error(t('info.errors.applyFailed', { message: result?.error ?? '?' }))
  return listAdapters({ platform, run })
}
