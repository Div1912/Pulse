#!/usr/bin/env node
/**
 * One-time, read-only download of the deployed Phoenix SBF programs that the Versus Sandbox loads into its local VM.
 * It only reads two accounts per program (program + programdata) over JSON-RPC. It sends no transaction and needs no key.
 *
 *   node sandbox/scripts/fetch-phoenix-programs.mjs            # writes sandbox/artifacts/*.so + manifest.json
 *   SOLANA_RPC_URL=https://... node sandbox/scripts/fetch-phoenix-programs.mjs
 *
 * File names match the Rise SDK's own mainnet cache names so the harness can point RISE_SDK_LOCALNET_*_SO at them.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const RPC = process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com'
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'artifacts')
/** Size of the upgradeable-loader ProgramData header (enum tag 4 + slot 8 + option 1 + authority 32). */
const PROGRAMDATA_HEADER = 45

const PROGRAMS = [
  {
    env: 'RISE_SDK_LOCALNET_ETERNAL_SO',
    file: 'phoenix_eternal-mainnet.so',
    id: 'EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih',
    name: 'phoenix-eternal',
  },
  {
    env: 'RISE_SDK_LOCALNET_EMBER_SO',
    file: 'phoenix_ember_program-mainnet.so',
    id: 'EMBERpYNE6ehWmXymZZS2skiFmCa9V5dp14e1iduM5qy',
    name: 'ember',
  },
  {
    env: 'RISE_SDK_LOCALNET_HAWKEYE_SO',
    file: 'phoenix_hawkeye-mainnet.so',
    id: 'RiSeVw3ZjNfsaXPRb4mgaqYaEEt41pNNJoDvVh7pgQj',
    name: 'hawkeye',
  },
  {
    env: 'RISE_SDK_LOCALNET_FLIGHT_SO',
    file: 'phoenix_flight-mainnet.so',
    id: 'F1ightu9cujFYo34k9CabifLrJT8qzfDVM2Q7BqhJn2W',
    name: 'flight',
  },
  {
    env: 'RISE_SDK_LOCALNET_FLICKER_SO',
    file: 'phoenix_flicker-mainnet.so',
    id: 'FLickryJ5sBSyBRj7sSzMnsP93jvPxEqNKjvG49q9CEU',
    name: 'flicker',
  },
]

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
function base58(bytes) {
  let n = 0n
  for (const b of bytes) n = n * 256n + BigInt(b)
  let s = ''
  while (n > 0n) {
    s = ALPHABET[Number(n % 58n)] + s
    n /= 58n
  }
  for (const b of bytes) {
    if (b !== 0) break
    s = '1' + s
  }
  return s
}

async function rpc(method, params) {
  const res = await fetch(RPC, {
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`)
  const body = await res.json()
  if (body.error) throw new Error(`${method}: ${body.error.message}`)
  return body.result
}

async function account(address) {
  const result = await rpc('getAccountInfo', [address, { commitment: 'finalized', encoding: 'base64' }])
  if (!result?.value) throw new Error(`account ${address} not found`)
  return { context: result.context, data: Buffer.from(result.value.data[0], 'base64'), owner: result.value.owner }
}

mkdirSync(OUT, { recursive: true })
const manifest = { programs: [], rpc: RPC.replace(/\?.*$/, ''), fetchedAt: new Date().toISOString() }
for (const p of PROGRAMS) {
  const program = await account(p.id)
  if (program.owner !== 'BPFLoaderUpgradeab1e11111111111111111111111')
    throw new Error(`${p.name}: not an upgradeable program`)
  if (program.data.readUInt32LE(0) !== 2) throw new Error(`${p.name}: program account is not in the Program state`)
  const programData = base58(program.data.subarray(4, 36))
  const pd = await account(programData)
  if (pd.data.readUInt32LE(0) !== 3) throw new Error(`${p.name}: programdata account is not in the ProgramData state`)
  const deploySlot = Number(pd.data.readBigUInt64LE(4))
  const elf = pd.data.subarray(PROGRAMDATA_HEADER)
  // Trailing zero padding is part of the allocated buffer, not the ELF; the loader accepts it, so keep the bytes as-is.
  writeFileSync(join(OUT, p.file), elf)
  const sha256 = createHash('sha256').update(elf).digest('hex')
  manifest.programs.push({ ...p, bytes: elf.length, deploySlot, programData, retrievedAtSlot: pd.context.slot, sha256 })
  console.log(`${p.name.padEnd(16)} ${p.id}  ${elf.length} bytes  sha256 ${sha256.slice(0, 16)}…`)
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(`\nSaved to ${OUT}`)
