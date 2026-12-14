import { getAddressDecoder } from '@solana/kit'

/**
 * Discriminators and account layouts of the pulse_markets program (contracts/idl/pulse_markets.json). A test checks
 * these against the IDL, so a program change that forgets the server fails CI.
 */
export const IX = {
  adminDecide: [215, 109, 229, 0, 126, 166, 182, 44],
  claim: [62, 198, 214, 193, 213, 159, 108, 210],
  collectFee: [60, 173, 247, 103, 4, 93, 130, 48],
  createMarket: [103, 226, 97, 235, 200, 188, 251, 254],
  dispute: [216, 92, 128, 146, 202, 85, 135, 73],
  finalizeManual: [71, 166, 112, 248, 72, 211, 190, 46],
  initConfig: [23, 235, 115, 232, 168, 96, 1, 231],
  placeStake: [22, 66, 171, 110, 117, 28, 158, 57],
  proposeManual: [112, 135, 174, 180, 15, 18, 26, 153],
  refund: [2, 96, 183, 251, 63, 208, 46, 46],
  resolveOracle: [88, 89, 32, 52, 205, 171, 184, 249],
  setPaused: [91, 60, 125, 192, 176, 225, 166, 218],
  snapshotStart: [108, 236, 59, 172, 109, 2, 70, 248],
  voidExpired: [179, 175, 239, 30, 9, 24, 238, 223],
} as const

export const ACCOUNT = {
  Config: [155, 12, 170, 224, 30, 250, 204, 130],
  Market: [219, 190, 213, 55, 0, 227, 198, 154],
  Position: [170, 188, 143, 228, 122, 64, 247, 208],
} as const

export const MAX_OUTCOMES = 8
export type MarketKind = 'battle' | 'target' | 'manual'
export type MarketStatus = 'open' | 'resolved' | 'voided'

export interface MarketAccount {
  id: bigint
  creator: string
  kind: MarketKind
  outcomes: number
  metaHash: Uint8Array
  feeds: string[]
  targetPrice: bigint
  targetExpo: number
  snapshotDone: boolean
  lockTs: number
  startTs: number
  endTs: number
  resolveDeadline: number
  totals: bigint[]
  total: bigint
  status: MarketStatus
  winner: number
  feeBps: number
  feeTaken: boolean
  proposed: number | null
  disputeEnd: number
  disputed: boolean
}

export interface PositionAccount {
  market: string
  owner: string
  outcome: number
  amount: bigint
  settled: boolean
}

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex')

/** Sequential Borsh reader. */
class Reader {
  private at = 8
  private readonly view: DataView
  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }
  u8() {
    return this.view.getUint8(this.at++)
  }
  bool() {
    return this.u8() === 1
  }
  u16() {
    const v = this.view.getUint16(this.at, true)
    this.at += 2
    return v
  }
  i32() {
    const v = this.view.getInt32(this.at, true)
    this.at += 4
    return v
  }
  u64() {
    const v = this.view.getBigUint64(this.at, true)
    this.at += 8
    return v
  }
  i64() {
    const v = this.view.getBigInt64(this.at, true)
    this.at += 8
    return v
  }
  bytesN(n: number) {
    const v = this.bytes.slice(this.at, this.at + n)
    this.at += n
    return v
  }
  pubkey() {
    return getAddressDecoder().decode(this.bytesN(32)) as string
  }
}

const hasDisc = (bytes: Uint8Array, disc: readonly number[]) => disc.every((b, i) => bytes[i] === b)
const KINDS: MarketKind[] = ['battle', 'target', 'manual']
const STATUSES: MarketStatus[] = ['open', 'resolved', 'voided']

export function decodeMarket(bytes: Uint8Array): MarketAccount | null {
  if (bytes.length < 8 || !hasDisc(bytes, ACCOUNT.Market)) return null
  const r = new Reader(bytes)
  const id = r.u64()
  const creator = r.pubkey()
  const kind = KINDS[r.u8()]
  const outcomes = r.u8()
  const metaHash = r.bytesN(32)
  const feeds = Array.from({ length: MAX_OUTCOMES }, () => hex(r.bytesN(32)))
  const targetPrice = r.i64()
  const targetExpo = r.i32()
  for (let i = 0; i < MAX_OUTCOMES; i++) r.i64() // start prices
  for (let i = 0; i < MAX_OUTCOMES; i++) r.i32() // start exponents
  const snapshotDone = r.bool()
  const lockTs = Number(r.i64())
  const startTs = Number(r.i64())
  const endTs = Number(r.i64())
  const resolveDeadline = Number(r.i64())
  const totals = Array.from({ length: MAX_OUTCOMES }, () => r.u64())
  const total = r.u64()
  const status = STATUSES[r.u8()]
  const winner = r.u8()
  const feeBps = r.u16()
  const feeTaken = r.bool()
  const proposed = r.u8() === 1 ? r.u8() : null
  const disputeEnd = Number(r.i64())
  const disputed = r.bool()
  if (!kind || !status) return null
  return {
    creator,
    disputeEnd,
    disputed,
    endTs,
    feeBps,
    feeTaken,
    feeds: feeds.slice(0, outcomes),
    id,
    kind,
    lockTs,
    metaHash,
    outcomes,
    proposed,
    resolveDeadline,
    snapshotDone,
    startTs,
    status,
    targetExpo,
    targetPrice,
    total,
    totals: totals.slice(0, outcomes),
    winner,
  }
}

export function decodePosition(bytes: Uint8Array): PositionAccount | null {
  if (bytes.length < 8 || !hasDisc(bytes, ACCOUNT.Position)) return null
  const r = new Reader(bytes)
  return { market: r.pubkey(), owner: r.pubkey(), outcome: r.u8(), amount: r.u64(), settled: r.bool() }
}

/** Byte offset of Position.owner (after the discriminator and market), for getProgramAccounts filters. */
export const POSITION_OWNER_OFFSET = 8 + 32

/** Same payout as the program: stake + floor(stake * (losing - fee) / winning). */
export function payout(stake: bigint, winning: bigint, losing: bigint, feeBps: number): bigint {
  if (winning === 0n || stake > winning) return 0n
  const net = losing - (losing * BigInt(feeBps)) / 10_000n
  return stake + (stake * net) / winning
}

export interface ConfigAccount {
  admin: string
  resolver: string
  treasury: string
  stakeMint: string
  feeBps: number
  paused: boolean
  minStake: bigint
  maxStake: bigint
  maxStalenessSecs: number
  maxConfBps: number
  disputeSecs: number
  nextMarketId: bigint
}

export function decodeConfig(bytes: Uint8Array): ConfigAccount | null {
  if (bytes.length < 8 || !hasDisc(bytes, ACCOUNT.Config)) return null
  const r = new Reader(bytes)
  const admin = r.pubkey()
  const resolver = r.pubkey()
  const treasury = r.pubkey()
  const stakeMint = r.pubkey()
  const feeBps = r.u16()
  const paused = r.bool()
  const minStake = r.u64()
  const maxStake = r.u64()
  const maxStalenessSecs = Number(r.i64())
  const maxConfBps = r.u16()
  const disputeSecs = Number(r.i64())
  const nextMarketId = r.u64()
  return {
    admin,
    disputeSecs,
    feeBps,
    maxConfBps,
    maxStake,
    maxStalenessSecs,
    minStake,
    nextMarketId,
    paused,
    resolver,
    stakeMint,
    treasury,
  }
}
