#!/usr/bin/env node
/**
 * Plan §08 / §10 "No secrets in the APK": unzips an APK (or AAB) and searches every file, the JS bundle included, for
 * key patterns. Exits 1 when anything is found. Usage: node scripts/scan-apk-secrets.mjs path/to/app-release.apk
 * Also checks for the exact values in server/.env when that file exists, so a leaked key is caught even if its format
 * is unknown.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const apk = process.argv[2]
if (!apk || !existsSync(apk)) {
  console.error('Usage: node scripts/scan-apk-secrets.mjs path/to/app-release.apk')
  process.exit(2)
}

const PATTERNS = [
  ['CoinGecko key', /CG-[A-Za-z0-9]{20,}/],
  ['Jupiter key', /jup_[A-Za-z0-9_]{16,}/],
  ['Supabase secret key', /sb_secret_[A-Za-z0-9_-]{10,}/],
  ['JWT / service-role token', /eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/],
  ['Private key block', /-----BEGIN (RSA |EC )?PRIVATE KEY-----/],
  ['Helius RPC key', /helius-rpc\.com\/\?api-key=[0-9a-f-]{20,}/i],
  ['QuickNode endpoint', /quiknode\.pro\/[0-9a-f]{20,}/i],
]

// Exact values from server/.env (never printed, only matched).
const envFile = join(import.meta.dirname, '..', 'server', '.env')
const exact = existsSync(envFile)
  ? readFileSync(envFile, 'utf8')
      .split('\n')
      .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/))
      .filter((m) => m && /KEY|SECRET|TOKEN|PASSWORD/.test(m[1]) && m[2].length >= 12)
      .map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')])
  : []

const dir = mkdtempSync(join(tmpdir(), 'pulse-apk-'))
try {
  execFileSync('unzip', ['-q', '-o', apk, '-d', dir])
} catch {
  console.error('Could not unzip the APK (is `unzip` installed?).')
  process.exit(2)
}

const files = []
const walk = (d) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name)
    if (statSync(p).isDirectory()) walk(p)
    else files.push(p)
  }
}
walk(dir)

const hits = []
for (const file of files) {
  const text = readFileSync(file).toString('latin1')
  for (const [name, re] of PATTERNS) if (re.test(text)) hits.push(`${name} in ${file.slice(dir.length + 1)}`)
  for (const [name, value] of exact)
    if (text.includes(value)) hits.push(`value of ${name} in ${file.slice(dir.length + 1)}`)
}
rmSync(dir, { force: true, recursive: true })

console.log(
  `Scanned ${files.length} files in ${apk}${exact.length ? `, plus ${exact.length} values from server/.env` : ''}.`,
)
if (hits.length) {
  console.error(`SECRETS FOUND (${hits.length}):\n- ${hits.join('\n- ')}`)
  process.exit(1)
}
console.log('No secrets found.')
