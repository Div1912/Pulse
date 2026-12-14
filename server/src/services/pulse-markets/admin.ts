import { AccountRole, address, getAddressEncoder, type Address, type Instruction } from '@solana/kit'

import { configPda, marketPda, pulseMarketsEnv, TOKEN_PROGRAM, vaultPda } from './client'
import { IX, MAX_OUTCOMES } from './layout'

/** Instruction builders only the admin script uses (config and market creation, manual results, pause). */

const SYSTEM_PROGRAM = address('11111111111111111111111111111111')
const enc = getAddressEncoder()

function programId(): Address {
  const id = pulseMarketsEnv().programId
  if (!id) throw new Error('Set PULSE_MARKETS_PROGRAM_ID first.')
  return address(id)
}

class Writer {
  private readonly out: number[] = []
  constructor(disc: readonly number[]) {
    this.out.push(...disc)
  }
  u8(v: number) {
    this.out.push(v & 0xff)
    return this
  }
  u16(v: number) {
    this.out.push(v & 0xff, (v >> 8) & 0xff)
    return this
  }
  i32(v: number) {
    const b = new Uint8Array(4)
    new DataView(b.buffer).setInt32(0, v, true)
    this.out.push(...b)
    return this
  }
  i64(v: bigint) {
    const b = new Uint8Array(8)
    new DataView(b.buffer).setBigInt64(0, v, true)
    this.out.push(...b)
    return this
  }
  bytes(b: Uint8Array) {
    this.out.push(...b)
    return this
  }
  pubkey(a: Address) {
    return this.bytes(new Uint8Array(enc.encode(a)))
  }
  done() {
    return new Uint8Array(this.out)
  }
}

export interface ConfigInput {
  resolver: Address
  treasury: Address
  feeBps: number
  minStake: bigint
  maxStake: bigint
  maxStalenessSecs: number
  maxConfBps: number
  disputeSecs: number
}

export function encodeConfigParams(disc: readonly number[], c: ConfigInput) {
  return new Writer(disc)
    .pubkey(c.resolver)
    .pubkey(c.treasury)
    .u16(c.feeBps)
    .i64(c.minStake)
    .i64(c.maxStake)
    .i64(BigInt(c.maxStalenessSecs))
    .u16(c.maxConfBps)
    .i64(BigInt(c.disputeSecs))
    .done()
}

export async function initConfigIx(admin: Address, stakeMint: Address, c: ConfigInput): Promise<Instruction> {
  return {
    accounts: [
      { address: admin, role: AccountRole.WRITABLE_SIGNER },
      { address: await configPda(), role: AccountRole.WRITABLE },
      { address: stakeMint, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    data: encodeConfigParams(IX.initConfig, c),
    programAddress: programId(),
  }
}

export interface MarketInput {
  kind: 'battle' | 'target' | 'manual'
  outcomes: number
  metaHash: Uint8Array
  /** Pyth feed ids (hex, 32 bytes) per outcome for battles, one for targets. */
  feeds: string[]
  targetPrice: bigint
  targetExpo: number
  lockTs: number
  startTs: number
  endTs: number
  resolveDeadline: number
}

export function encodeMarketParams(m: MarketInput) {
  const w = new Writer(IX.createMarket)
    .u8(m.kind === 'battle' ? 0 : m.kind === 'target' ? 1 : 2)
    .u8(m.outcomes)
    .bytes(m.metaHash)
  for (let i = 0; i < MAX_OUTCOMES; i++) {
    const hex = (m.feeds[i] ?? '').replace(/^0x/, '')
    w.bytes(hex.length === 64 ? Uint8Array.from(Buffer.from(hex, 'hex')) : new Uint8Array(32))
  }
  return w
    .i64(m.targetPrice)
    .i32(m.targetExpo)
    .i64(BigInt(m.lockTs))
    .i64(BigInt(m.startTs))
    .i64(BigInt(m.endTs))
    .i64(BigInt(m.resolveDeadline))
    .done()
}

export async function createMarketIx(
  creator: Address,
  stakeMint: Address,
  nextId: bigint,
  m: MarketInput,
): Promise<Instruction> {
  const market = await marketPda(nextId)
  return {
    accounts: [
      { address: creator, role: AccountRole.WRITABLE_SIGNER },
      { address: await configPda(), role: AccountRole.WRITABLE },
      { address: market, role: AccountRole.WRITABLE },
      { address: await vaultPda(market), role: AccountRole.WRITABLE },
      { address: stakeMint, role: AccountRole.READONLY },
      { address: TOKEN_PROGRAM, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    data: encodeMarketParams(m),
    programAddress: programId(),
  }
}

export async function proposeManualIx(resolver: Address, marketId: bigint, outcome: number): Promise<Instruction> {
  return {
    accounts: [
      { address: resolver, role: AccountRole.READONLY_SIGNER },
      { address: await configPda(), role: AccountRole.READONLY },
      { address: await marketPda(marketId), role: AccountRole.WRITABLE },
    ],
    data: new Writer(IX.proposeManual).u8(outcome).done(),
    programAddress: programId(),
  }
}

export async function setPausedIx(admin: Address, paused: boolean): Promise<Instruction> {
  return {
    accounts: [
      { address: admin, role: AccountRole.READONLY_SIGNER },
      { address: await configPda(), role: AccountRole.WRITABLE },
    ],
    data: new Writer(IX.setPaused).u8(paused ? 1 : 0).done(),
    programAddress: programId(),
  }
}

/** Admin settles a disputed manual market: an outcome index, or null to void and refund everyone. */
export async function adminDecideIx(admin: Address, marketId: bigint, outcome: number | null): Promise<Instruction> {
  const w = new Writer(IX.adminDecide)
  if (outcome === null) w.u8(0)
  else w.u8(1).u8(outcome)
  return {
    accounts: [
      { address: admin, role: AccountRole.READONLY_SIGNER },
      { address: await configPda(), role: AccountRole.READONLY },
      { address: await marketPda(marketId), role: AccountRole.WRITABLE },
    ],
    data: w.done(),
    programAddress: programId(),
  }
}

/** Parses a positive decimal price string (e.g. "250.50") into Pyth-style integer + negative exponent. */
export function parseDecimalPrice(raw: string): { expo: number; price: bigint } {
  const clean = raw.trim()
  if (!/^\d+(\.\d+)?$/.test(clean)) throw new Error(`Invalid target price: ${raw}`)
  const [whole, frac = ''] = clean.split('.')
  const digits = `${whole}${frac}`.replace(/^0+/, '')
  if (!digits) throw new Error(`Target price must be positive: ${raw}`)
  return { expo: frac.length === 0 ? 0 : -frac.length, price: BigInt(digits) }
}
