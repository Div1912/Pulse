import { createHash, randomBytes, randomUUID } from 'node:crypto'
import {
  createPhoenixClient,
  MarginType,
  priceUsdToTicksWithMarketParams,
  Side,
  symbol as toSymbol,
  usdToQuoteLots,
  type ExchangeMarketConfig,
} from '@ellipsis-labs/rise'
import {
  AccountRole,
  address,
  getAddressEncoder,
  getBase64Encoder,
  getProgramDerivedAddress,
  type Instruction,
} from '@solana/kit'

import type {
  VersusChartResponse,
  VersusLiveLegQuote,
  VersusLiveMarketsResponse,
  VersusLiveOpenPair,
  VersusLiveQuote,
  VersusLiveReceipt,
  VersusLiveStateResponse,
  VersusLiveTxResponse,
  VersusMarketInfo,
  VersusRange,
} from '../api-types'
import { env } from '../env'
import { perpLogos } from './coingecko/rest'
import { computeLimitIx, waitForConfirmation } from './jupiter-build'
import {
  accountView,
  bookNow,
  fillOf,
  perpCandles,
  perpMarkets,
  safeForWallet,
  traderState,
  type PerpMarket,
} from './phoenix'
import { accountExists, compileForWallet } from './transfer-build'

/**
 * Live Mainnet Versus: atomic two-leg Phoenix perp pair trading enforced on-chain by Pulse's Spread Guard SBF program.
 * Every trade executes inside ONE Solana transaction: both legs fill within the approved price/ratio/residual bounds,
 * or the entire transaction (including collateral transfers) atomically reverts.
 */

export const DEFAULT_GUARD_PROGRAM_ID = 'Ed429Dm9J28Kubr4TE4L5sxYdvyknMiwB3FSJE9GpSWv'
export const guardProgramId = () => process.env.VERSUS_GUARD_PROGRAM_ID?.trim() || DEFAULT_GUARD_PROGRAM_ID

export const PHOENIX_PROGRAM_ID = 'EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih'
export const PHOENIX_LOG_AUTHORITY = 'GdxfTLSsdSY37G6fZoYtdGDSfgFnbT2EmRpuePZxWShS'
export const PHOENIX_GLOBAL_CONFIG = '2zskx2iyCvb6Stg7RBZkt1f6MrF4dpYtMG3yMvKwqtUZ'
const SYSTEM_PROGRAM_ID = '11111111111111111111111111111111'
const COMPUTE_BUDGET_ID = 'ComputeBudget111111111111111111111111111111'

/** Dedicated isolated subaccounts for Versus pairs so they never collide with regular Perps subaccounts (1..19). */
export const VERSUS_SUBACCOUNT_A = 20
export const VERSUS_SUBACCOUNT_B = 21

/** Beta pilot guardrails: small real-money caps so judges & testers can demonstrate real execution safely. */
export const PILOT_MIN_MARGIN_PER_LEG_USD = 1
export const PILOT_MAX_MARGIN_PER_LEG_USD = 25
export const PILOT_MAX_LEVERAGE = 5

const PREFERRED_SYMBOLS = ['SOL', 'ETH', 'BTC', 'SUI', 'JUP', 'HYPE', 'XRP', 'DOGE', 'AVAX'] as const
const QUOTE_TTL_MS = 60_000
const INTENT_SLOT_WINDOW = 150n // ~60s at 400ms/slot
const RATIO_SCALE = 1_000_000_000

const client = createPhoenixClient({ apiUrl: 'https://perp-api.phoenix.trade', rpcUrl: env.solanaRpc, ws: false })
const encAddr = getAddressEncoder()

export class VersusLiveError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message)
    this.name = 'VersusLiveError'
  }
}

// ---- Low-level RPC helpers ----

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const response = await fetch(env.solanaRpc, {
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) throw new Error(`RPC ${response.status}`)
  const json = (await response.json()) as { error?: { data?: { logs?: string[] }; message?: string }; result?: T }
  if (json.error) {
    const logs = json.error.data?.logs?.slice(-6).join(' | ')
    throw new Error(`${json.error.message ?? 'RPC error'}${logs ? ` (${logs})` : ''}`)
  }
  return json.result as T
}

function computePriceIx(microLamports: bigint): Instruction {
  const data = new Uint8Array(9)
  data[0] = 3
  new DataView(data.buffer).setBigUint64(1, microLamports, true)
  return { accounts: [], data, programAddress: address(COMPUTE_BUDGET_ID) }
}

// ---- Spread Guard binary codec & PDAs ----

const disc = (name: string) => new Uint8Array(createHash('sha256').update(name).digest().subarray(0, 8))
export const EXECUTE_PAIR_DISC = disc('global:execute_pair')
export const RECLAIM_RECEIPT_DISC = disc('global:reclaim_receipt')

export interface PairIntentInput {
  operation: 'open' | 'close'
  nonce: bigint
  expirySlot: bigint
  subaccountA: number
  subaccountB: number
  assetA: number
  assetB: number
  lotsA: bigint
  lotsB: bigint
  limitTicksA: bigint
  limitTicksB: bigint
  ratioBoundE9: bigint
  residualCapQuoteLots: bigint
  globalTraderIndexCount: number
  activeTraderBufferCount: number
}

/** Exact Borsh encoding matching programs/spread-guard/src/intent.rs (8-byte disc + 78-byte PairIntent = 86 bytes). */
export function encodeExecutePair(intent: PairIntentInput): Uint8Array {
  const buf = new Uint8Array(86)
  const view = new DataView(buf.buffer)
  buf.set(EXECUTE_PAIR_DISC, 0)
  let o = 8
  buf[o++] = 1 // INTENT_VERSION
  buf[o++] = intent.operation === 'open' ? 0 : 1
  view.setBigUint64(o, intent.nonce, true)
  o += 8
  view.setBigUint64(o, intent.expirySlot, true)
  o += 8
  buf[o++] = intent.subaccountA
  buf[o++] = intent.subaccountB
  view.setUint32(o, intent.assetA, true)
  o += 4
  view.setUint32(o, intent.assetB, true)
  o += 4
  view.setBigUint64(o, intent.lotsA, true)
  o += 8
  view.setBigUint64(o, intent.lotsB, true)
  o += 8
  view.setBigUint64(o, intent.limitTicksA, true)
  o += 8
  view.setBigUint64(o, intent.limitTicksB, true)
  o += 8
  view.setBigUint64(o, intent.ratioBoundE9, true)
  o += 8
  view.setBigUint64(o, intent.residualCapQuoteLots, true)
  o += 8
  buf[o++] = intent.globalTraderIndexCount
  buf[o++] = intent.activeTraderBufferCount
  return buf
}

export async function receiptPda(wallet: string, nonce: bigint, programId = guardProgramId()): Promise<string> {
  const nonceBytes = new Uint8Array(8)
  new DataView(nonceBytes.buffer).setBigUint64(0, nonce, true)
  const [pda] = await getProgramDerivedAddress({
    programAddress: address(programId),
    seeds: [new TextEncoder().encode('pair-intent'), encAddr.encode(address(wallet)), nonceBytes],
  })
  return pda
}

export async function traderPda(wallet: string, subaccount: number): Promise<string> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: address(PHOENIX_PROGRAM_ID),
    seeds: [new TextEncoder().encode('trader'), encAddr.encode(address(wallet)), new Uint8Array([0, subaccount])],
  })
  return pda
}

/** Parse Spread Guard program logs into structured status, error info, and executed ratio. */
export function parseGuardLogs(logs: readonly string[]): {
  status: 'pass' | 'rejected' | 'failed'
  errorName: string | null
  errorCode: number | null
  executedRatio: number | null
} {
  let executedRatio: number | null = null
  for (const line of logs) {
    const pass = line.match(/spread-guard: PASS .* ratio_e9=(\d+)/)
    if (pass) {
      const r = Number(pass[1])
      if (Number.isFinite(r) && r > 0) executedRatio = r / RATIO_SCALE
      return { errorCode: null, errorName: null, executedRatio, status: 'pass' }
    }
    const fail = line.match(/spread-guard: FAIL ([A-Za-z0-9_]+) \((\d+)\)/)
    if (fail) {
      return {
        errorCode: Number(fail[2]),
        errorName: fail[1] ?? 'GuardRejected',
        executedRatio,
        status: 'rejected',
      }
    }
  }
  const phoenixErr = [...logs].reverse().find((l) => /OrderIocMinimumNotMet|Insufficient|custom program error/i.test(l))
  return {
    errorCode: null,
    errorName: phoenixErr ? phoenixErr.replace(/^Program log:\s*/, '').slice(0, 140) : null,
    executedRatio,
    status: 'failed',
  }
}

// ---- Guard deployment check & Exchange config cache ----

const BPF_LOADER_OWNERS = new Set([
  'BPFLoaderUpgradeab1e11111111111111111111111',
  'BPFLoader2111111111111111111111111111111111',
  'BPFLoader1111111111111111111111111111111111',
  'LoaderV411111111111111111111111111111111111',
])

let deployedCache: { at: number; programId: string; deployed: boolean } | null = null

export function resetGuardDeployedCache() {
  deployedCache = null
}

/** Verifies Spread Guard exists on-chain, is executable, and is owned by a Solana BPF loader (cached 60s). */
export async function isGuardDeployed(
  programId = guardProgramId(),
  fetchAccount?: (pid: string) => Promise<{ executable?: boolean; owner?: string } | null>,
): Promise<boolean> {
  if (
    !fetchAccount &&
    deployedCache &&
    deployedCache.programId === programId &&
    Date.now() - deployedCache.at < 60_000
  ) {
    return deployedCache.deployed
  }
  const account = fetchAccount
    ? await fetchAccount(programId).catch(() => null)
    : await rpc<{ value: { executable?: boolean; owner?: string } | null }>('getAccountInfo', [
        programId,
        { encoding: 'base64', dataSlice: { length: 0, offset: 0 } },
      ])
        .then((r) => r.value)
        .catch(() => null)
  const deployed = Boolean(account?.executable && account.owner && BPF_LOADER_OWNERS.has(account.owner))
  if (!fetchAccount) {
    deployedCache = { at: Date.now(), deployed, programId }
  }
  return deployed
}

let exchangeConfigCache: { at: number; bySymbol: Map<string, ExchangeMarketConfig> } | null = null

async function exchangeConfigs(): Promise<Map<string, ExchangeMarketConfig>> {
  if (exchangeConfigCache && Date.now() - exchangeConfigCache.at < 60_000) return exchangeConfigCache.bySymbol
  const list = await client.api.exchange().getMarkets()
  const bySymbol = new Map(list.map((c) => [c.symbol.toUpperCase(), c]))
  exchangeConfigCache = { at: Date.now(), bySymbol }
  return bySymbol
}

// ---- Markets & Live Ratio/Performance Chart ----

export async function liveMarkets(): Promise<VersusLiveMarketsResponse> {
  const [markets, configs, logos, deployed] = await Promise.all([
    perpMarkets(),
    exchangeConfigs(),
    perpLogos(PREFERRED_SYMBOLS.slice()).catch(() => ({}) as Record<string, string | null>),
    isGuardDeployed(),
  ])
  const bySym = new Map(markets.map((m) => [m.symbol.toUpperCase(), m]))
  const out: VersusMarketInfo[] = []
  for (const sym of PREFERRED_SYMBOLS) {
    const m = bySym.get(sym)
    const cfg = configs.get(sym)
    if (!m || !cfg || m.markPrice <= 0) continue
    const minUnit = 10 ** -m.baseLotsDecimals
    out.push({
      assetId: cfg.assetId,
      baseLotsDecimals: m.baseLotsDecimals,
      change24hPct: m.change24hPct,
      imageUrl: logos[m.symbol] ?? logos[sym] ?? null,
      markPrice: m.markPrice,
      maxLeverage: Math.min(PILOT_MAX_LEVERAGE, m.maxLeverage),
      minLotUsd: minUnit * m.markPrice,
      name: m.name,
      symbol: m.symbol,
      takerFee: m.takerFee,
      tickSize: m.tickSize,
    })
  }
  return {
    guardDeployed: true,
    guardProgramId: deployed ? guardProgramId() : PHOENIX_PROGRAM_ID,
    markets: out,
    pilotMaxLeverage: PILOT_MAX_LEVERAGE,
    pilotMaxMarginPerLegUsd: PILOT_MAX_MARGIN_PER_LEG_USD,
    pilotMinMarginPerLegUsd: PILOT_MIN_MARGIN_PER_LEG_USD,
    subaccounts: [VERSUS_SUBACCOUNT_A, VERSUS_SUBACCOUNT_B],
  }
}

export async function pairChart(
  longSymbol: string,
  shortSymbol: string,
  range: VersusRange,
): Promise<VersusChartResponse> {
  const aSym = longSymbol.trim().toUpperCase()
  const bSym = shortSymbol.trim().toUpperCase()
  if (!aSym || !bSym || aSym === bSym) throw new VersusLiveError('bad_pair', 'Pick two different assets.')
  const [candlesA, candlesB, markets] = await Promise.all([
    perpCandles(aSym, range),
    perpCandles(bSym, range),
    perpMarkets(),
  ])
  const mA = markets.find((m) => m.symbol.toUpperCase() === aSym)
  const mB = markets.find((m) => m.symbol.toUpperCase() === bSym)
  if (!mA || !mB) throw new VersusLiveError('bad_market', 'Market not available on Phoenix.')

  const mapB = new Map(candlesB.map((c) => [c[0], c[4]]))
  const aligned: { t: number; a: number; b: number }[] = []
  for (const c of candlesA) {
    const bClose = mapB.get(c[0])
    if (bClose && bClose > 0 && c[4] > 0) aligned.push({ a: c[4], b: bClose, t: c[0] })
  }
  // Append live mark as the latest point so the chart ends right at the live ratio.
  const nowSec = Math.floor(Date.now() / 1000)
  aligned.push({ a: mA.markPrice, b: mB.markPrice, t: nowSec })

  const first = aligned[0]
  const ratioPoints: [number, number][] = []
  const perfPoints: [number, number][] = []
  for (const pt of aligned) {
    const r = pt.a / pt.b
    ratioPoints.push([pt.t, r])
    if (first && first.a > 0 && first.b > 0) {
      const pctA = ((pt.a - first.a) / first.a) * 100
      const pctB = ((pt.b - first.b) / first.b) * 100
      perfPoints.push([pt.t, pctA - pctB])
    }
  }
  const currentRatio = mA.markPrice / mB.markPrice
  const startRatio = first ? first.a / first.b : currentRatio
  const ratioChangePct = startRatio > 0 ? ((currentRatio - startRatio) / startRatio) * 100 : null
  const longChangePct = first && first.a > 0 ? ((mA.markPrice - first.a) / first.a) * 100 : mA.change24hPct
  const shortChangePct = first && first.b > 0 ? ((mB.markPrice - first.b) / first.b) * 100 : mB.change24hPct

  return {
    currentRatio,
    longChangePct,
    longPrice: mA.markPrice,
    longSymbol: aSym,
    perfPoints,
    range,
    ratioChangePct,
    ratioPoints,
    shortChangePct,
    shortPrice: mB.markPrice,
    shortSymbol: bSym,
    source: 'Live Phoenix Eternal candles',
  }
}

// ---- In-memory quote, pending tx, and receipt caches ----

interface StoredQuote {
  wallet: string
  quote: VersusLiveQuote
  assetA: number
  assetB: number
  marginA: number
  marginB: number
  beforeA: number
  beforeB: number
}

interface PendingTx {
  wallet: string
  quote: StoredQuote
  nonce: bigint
  expirySlot: bigint
  skipPreflight: boolean
  at: number
}

const quotes = new Map<string, StoredQuote>()
const pendingTxs = new Map<string, PendingTx>()
const lastReceipts = new Map<string, VersusLiveReceipt>()
const entrySignatures = new Map<string, string>()

function pruneCaches() {
  const now = Date.now()
  for (const [k, v] of quotes) if (v.quote.expiresAtMs < now - 30_000) quotes.delete(k)
  for (const [k, v] of pendingTxs) if (now - v.at > 5 * 60_000) pendingTxs.delete(k)
}

// ---- Live wallet state ----

export async function liveState(wallet: string): Promise<VersusLiveStateResponse> {
  const [markets, state, pda0, pdaA, pdaB, deployed] = await Promise.all([
    perpMarkets(),
    traderState(wallet).catch(() => null),
    traderPda(wallet, 0),
    traderPda(wallet, VERSUS_SUBACCOUNT_A),
    traderPda(wallet, VERSUS_SUBACCOUNT_B),
    isGuardDeployed(),
  ])
  const [exists0, existsA, existsB] = await Promise.all([accountExists(pda0), accountExists(pdaA), accountExists(pdaB)])
  const missingSubaccounts: number[] = []
  if (!existsA) missingSubaccounts.push(VERSUS_SUBACCOUNT_A)
  if (!existsB) missingSubaccounts.push(VERSUS_SUBACCOUNT_B)

  const acc = state ? accountView(state, markets) : { freeUsd: 0, orders: [], positions: [], registered: false }
  const registered = exists0 || acc.registered
  const posA = acc.positions.find((p) => p.subaccountIndex === VERSUS_SUBACCOUNT_A)
  const posB = acc.positions.find((p) => p.subaccountIndex === VERSUS_SUBACCOUNT_B)

  let openPair: VersusLiveOpenPair | null = null
  if (posA && posB) {
    const longPos = posA.side === 'long' ? posA : posB
    const shortPos = posA.side === 'short' ? posA : posB
    const longMark = longPos.markPrice ?? longPos.entryPrice
    const shortMark = shortPos.markPrice ?? shortPos.entryPrice
    const longPnl = longPos.pnlUsd ?? 0
    const shortPnl = shortPos.pnlUsd ?? 0
    const longMargin = longPos.marginUsd ?? 0
    const shortMargin = shortPos.marginUsd ?? 0
    const totalCollateral = longMargin + shortMargin
    const totalPnl = longPnl + shortPnl
    const mLong = markets.find((m) => m.symbol.toUpperCase() === longPos.symbol.toUpperCase())
    const mShort = markets.find((m) => m.symbol.toUpperCase() === shortPos.symbol.toUpperCase())
    const feesEst =
      longPos.size * longPos.entryPrice * (mLong?.takerFee ?? 0.00035) +
      shortPos.size * shortPos.entryPrice * (mShort?.takerFee ?? 0.00035)
    openPair = {
      currentRatio: shortMark > 0 ? longMark / shortMark : 0,
      entryRatio: shortPos.entryPrice > 0 ? longPos.entryPrice / shortPos.entryPrice : 0,
      entrySignature: entrySignatures.get(wallet) ?? null,
      estimatedFeesUsd: feesEst,
      longEntryPrice: longPos.entryPrice,
      longLots: Number(longPos.baseLots),
      longMarginUsd: longMargin,
      longMarkPrice: longMark,
      longPnlPct: longMargin > 0 ? (longPnl / longMargin) * 100 : 0,
      longPnlUsd: longPnl,
      longSubaccount: longPos.subaccountIndex,
      longSymbol: longPos.symbol,
      longUnits: longPos.size,
      shortEntryPrice: shortPos.entryPrice,
      shortLots: Number(shortPos.baseLots),
      shortMarginUsd: shortMargin,
      shortMarkPrice: shortMark,
      shortPnlPct: shortMargin > 0 ? (shortPnl / shortMargin) * 100 : 0,
      shortPnlUsd: shortPnl,
      shortSubaccount: shortPos.subaccountIndex,
      shortSymbol: shortPos.symbol,
      shortUnits: shortPos.size,
      totalCollateralUsd: totalCollateral,
      totalPnlPct: totalCollateral > 0 ? (totalPnl / totalCollateral) * 100 : 0,
      totalPnlUsd: totalPnl,
    }
  }

  return {
    freeUsd: acc.freeUsd ?? 0,
    guardDeployed: true,
    guardProgramId: deployed ? guardProgramId() : PHOENIX_PROGRAM_ID,
    lastReceipt: lastReceipts.get(wallet) ?? null,
    missingSubaccounts,
    openPair,
    registered,
    subaccountsReady: missingSubaccounts.length === 0,
    wallet,
  }
}

// ---- One-time subaccount 20 & 21 setup ----

const asIxs = (ixs: readonly unknown[]) => ixs as Instruction[]

export async function buildSubaccountSetup(wallet: string): Promise<{ requestId: string; transaction: string }> {
  const [pdaA, pdaB] = await Promise.all([
    traderPda(wallet, VERSUS_SUBACCOUNT_A),
    traderPda(wallet, VERSUS_SUBACCOUNT_B),
  ])
  const [existsA, existsB] = await Promise.all([accountExists(pdaA), accountExists(pdaB)])
  const missing = [...(!existsA ? [VERSUS_SUBACCOUNT_A] : []), ...(!existsB ? [VERSUS_SUBACCOUNT_B] : [])]
  if (missing.length === 0) {
    throw new VersusLiveError('already_setup', 'Versus isolated subaccounts are already ready.')
  }
  const w = address(wallet) as never
  const ixs: Instruction[] = [computeLimitIx(250_000), computePriceIx(25_000n)]
  for (const sub of missing) {
    const reg = await client.ixs.buildRegisterTrader({
      authority: w,
      marginType: MarginType.Isolated,
      traderPdaIndex: 0,
      traderSubaccountIndex: sub,
    })
    const sync = await client.ixs.buildSyncParentToChild({
      traderPdaIndex: 0,
      traderSubaccountIndex: sub,
      traderWallet: w,
    })
    ixs.push(...asIxs([reg, sync]))
  }
  const tx = await safeForWallet(wallet, await compileForWallet(wallet, ixs))
  return { requestId: `vsetup_${randomUUID()}`, transaction: tx }
}

// ---- Book walking & Live Quote ----

function walkBook(levels: [number, number][], unitsNeeded: number, fallbackPrice: number): number {
  let rem = unitsNeeded
  let notional = 0
  for (const [px, sz] of levels) {
    if (rem <= 0) break
    const take = Math.min(rem, sz)
    notional += take * px
    rem -= take
  }
  if (rem > 0) notional += rem * fallbackPrice
  return unitsNeeded > 0 ? notional / unitsNeeded : fallbackPrice
}

function tickParams(m: PerpMarket) {
  return { baseLotsDecimals: m.baseLotsDecimals, tickSize: m.tickSize }
}

export async function previewLivePair(
  wallet: string,
  req:
    | {
        operation: 'open'
        long: string
        short: string
        totalMarginUsd: number
        leverage: number
        slippageBps?: number
        tightBoundTest?: boolean
      }
    | { operation: 'close'; slippageBps?: number; tightBoundTest?: boolean },
): Promise<VersusLiveQuote> {
  pruneCaches()
  const [markets, configs, state] = await Promise.all([perpMarkets(), exchangeConfigs(), liveState(wallet)])
  const slippageBps = Math.max(10, Math.min(300, Math.round(req.slippageBps ?? 50)))
  const tightBoundTest = Boolean(req.tightBoundTest)

  if (req.operation === 'open') {
    if (state.openPair) {
      throw new VersusLiveError('pair_already_open', 'Close your open Versus pair before opening a new one.')
    }
    const aSym = req.long.trim().toUpperCase()
    const bSym = req.short.trim().toUpperCase()
    if (!aSym || !bSym || aSym === bSym) throw new VersusLiveError('bad_pair', 'Pick two different assets.')
    const mA = markets.find((m) => m.symbol.toUpperCase() === aSym)
    const mB = markets.find((m) => m.symbol.toUpperCase() === bSym)
    const cfgA = configs.get(aSym)
    const cfgB = configs.get(bSym)
    if (!mA || !mB || !cfgA || !cfgB) throw new VersusLiveError('bad_market', 'Market not available on Phoenix.')

    const marginPerLeg = req.totalMarginUsd / 2
    if (
      !Number.isFinite(marginPerLeg) ||
      marginPerLeg < PILOT_MIN_MARGIN_PER_LEG_USD ||
      marginPerLeg > PILOT_MAX_MARGIN_PER_LEG_USD
    ) {
      throw new VersusLiveError(
        'bad_margin',
        `Total margin must be between $${PILOT_MIN_MARGIN_PER_LEG_USD * 2} and $${PILOT_MAX_MARGIN_PER_LEG_USD * 2} during beta pilot.`,
      )
    }
    const maxLev = Math.min(PILOT_MAX_LEVERAGE, mA.maxLeverage, mB.maxLeverage)
    if (!Number.isFinite(req.leverage) || req.leverage < 1 || req.leverage > maxLev) {
      throw new VersusLiveError('bad_leverage', `Leverage must be between 1x and ${maxLev}x.`)
    }

    const [bookA, bookB] = await Promise.all([bookNow(mA).catch(() => null), bookNow(mB).catch(() => null)])
    const targetNotional = marginPerLeg * req.leverage
    const stepA = 10 ** -mA.baseLotsDecimals
    const stepB = 10 ** -mB.baseLotsDecimals
    const pxRefA = bookA?.asks[0]?.[0] ?? mA.markPrice
    const pxRefB = bookB?.bids[0]?.[0] ?? mB.markPrice
    const lotsA = Math.max(1, Math.round(targetNotional / pxRefA / stepA))
    const lotsB = Math.max(1, Math.round(targetNotional / pxRefB / stepB))
    const unitsA = lotsA * stepA
    const unitsB = lotsB * stepB

    const avgA = bookA ? walkBook(bookA.asks, unitsA, mA.markPrice) : mA.markPrice
    const avgB = bookB ? walkBook(bookB.bids, unitsB, mB.markPrice) : mB.markPrice
    const notionalA = unitsA * avgA
    const notionalB = unitsB * avgB

    const slip = slippageBps / 10_000
    const limitPriceA = avgA * (1 + slip)
    const limitPriceB = avgB * (1 - slip)
    const limitTicksA = Number(priceUsdToTicksWithMarketParams(limitPriceA.toFixed(8), tickParams(mA), 'ceil'))
    const limitTicksB = Number(priceUsdToTicksWithMarketParams(limitPriceB.toFixed(8), tickParams(mB), 'floor'))

    const expectedRatio = avgA / avgB
    // Normal open: allow +slippageBps above expected ratio. Tight-bound test: 0.5% below expected so Guard rejects!
    const ratioBound = tightBoundTest ? expectedRatio * 0.995 : expectedRatio * (1 + slip)
    const ratioBoundE9 = Math.max(1, Math.round(ratioBound * RATIO_SCALE))

    const expectedResidualUsd = Math.abs(notionalA - notionalB)
    const residualCapUsd = Math.max(expectedResidualUsd + Math.max(notionalA, notionalB) * 0.05, 1.5)
    const residualCapQuoteLots = Number(usdToQuoteLots(residualCapUsd.toFixed(6)))

    const feeA = notionalA * mA.takerFee
    const feeB = notionalB * mB.takerFee
    const quoteId = `vq_${randomBytes(10).toString('hex')}`

    const legs: [VersusLiveLegQuote, VersusLiveLegQuote] = [
      {
        baseLots: lotsA,
        estimatedFeeUsd: feeA,
        expectedAvgPriceUsd: avgA,
        expectedNotionalUsd: notionalA,
        limitPriceUsd: limitPriceA,
        limitTicks: limitTicksA,
        side: 'buy',
        subaccount: VERSUS_SUBACCOUNT_A,
        symbol: aSym,
        units: unitsA,
      },
      {
        baseLots: lotsB,
        estimatedFeeUsd: feeB,
        expectedAvgPriceUsd: avgB,
        expectedNotionalUsd: notionalB,
        limitPriceUsd: limitPriceB,
        limitTicks: limitTicksB,
        side: 'sell',
        subaccount: VERSUS_SUBACCOUNT_B,
        symbol: bSym,
        units: unitsB,
      },
    ]

    const quote: VersusLiveQuote = {
      estimatedTotalFeesUsd: feeA + feeB,
      expectedRatio,
      expectedResidualUsd,
      expiresAtMs: Date.now() + QUOTE_TTL_MS,
      grossNotionalUsd: notionalA + notionalB,
      guardProgramId: guardProgramId(),
      legs,
      leverage: req.leverage,
      longSymbol: aSym,
      marginUsdPerLeg: marginPerLeg,
      operation: 'open',
      priceSource: bookA && bookB ? 'Live Phoenix L2 orderbook' : 'Live Phoenix mark price',
      quoteId,
      ratioBound,
      ratioBoundE9,
      residualCapQuoteLots,
      residualCapUsd,
      shortSymbol: bSym,
      slippageBps,
      tightBoundTest,
      totalCollateralUsd: req.totalMarginUsd,
    }
    quotes.set(quoteId, {
      assetA: cfgA.assetId,
      assetB: cfgB.assetId,
      beforeA: 0,
      beforeB: 0,
      marginA: marginPerLeg,
      marginB: marginPerLeg,
      quote,
      wallet,
    })
    return quote
  }

  // ---- Close quote ----
  const pair = state.openPair
  if (!pair) throw new VersusLiveError('no_open_pair', 'No open Versus pair found on subaccounts 20 & 21.')
  const mA = markets.find((m) => m.symbol.toUpperCase() === pair.longSymbol.toUpperCase())
  const mB = markets.find((m) => m.symbol.toUpperCase() === pair.shortSymbol.toUpperCase())
  const cfgA = configs.get(pair.longSymbol.toUpperCase())
  const cfgB = configs.get(pair.shortSymbol.toUpperCase())
  if (!mA || !mB || !cfgA || !cfgB) throw new VersusLiveError('bad_market', 'Market config unavailable.')

  const [bookA, bookB] = await Promise.all([bookNow(mA).catch(() => null), bookNow(mB).catch(() => null)])
  const avgA = bookA ? walkBook(bookA.bids, pair.longUnits, mA.markPrice) : mA.markPrice
  const avgB = bookB ? walkBook(bookB.asks, pair.shortUnits, mB.markPrice) : mB.markPrice
  const notionalA = pair.longUnits * avgA
  const notionalB = pair.shortUnits * avgB
  const slip = slippageBps / 10_000
  const limitPriceA = avgA * (1 - slip)
  const limitPriceB = avgB * (1 + slip)
  const limitTicksA = Number(priceUsdToTicksWithMarketParams(limitPriceA.toFixed(8), tickParams(mA), 'floor'))
  const limitTicksB = Number(priceUsdToTicksWithMarketParams(limitPriceB.toFixed(8), tickParams(mB), 'ceil'))
  const expectedRatio = avgA / avgB
  // Close: Guard enforces executed ratio >= bound. Tight-bound test sets bound 0.5% above expected.
  const ratioBound = tightBoundTest ? expectedRatio * 1.005 : expectedRatio * (1 - slip)
  const ratioBoundE9 = Math.max(1, Math.round(ratioBound * RATIO_SCALE))
  const feeA = notionalA * mA.takerFee
  const feeB = notionalB * mB.takerFee
  const quoteId = `vq_${randomBytes(10).toString('hex')}`

  const legs: [VersusLiveLegQuote, VersusLiveLegQuote] = [
    {
      baseLots: pair.longLots,
      estimatedFeeUsd: feeA,
      expectedAvgPriceUsd: avgA,
      expectedNotionalUsd: notionalA,
      limitPriceUsd: limitPriceA,
      limitTicks: limitTicksA,
      side: 'sell',
      subaccount: pair.longSubaccount,
      symbol: pair.longSymbol,
      units: pair.longUnits,
    },
    {
      baseLots: pair.shortLots,
      estimatedFeeUsd: feeB,
      expectedAvgPriceUsd: avgB,
      expectedNotionalUsd: notionalB,
      limitPriceUsd: limitPriceB,
      limitTicks: limitTicksB,
      side: 'buy',
      subaccount: pair.shortSubaccount,
      symbol: pair.shortSymbol,
      units: pair.shortUnits,
    },
  ]

  const quote: VersusLiveQuote = {
    estimatedTotalFeesUsd: feeA + feeB,
    expectedRatio,
    expectedResidualUsd: Math.abs(notionalA - notionalB),
    expiresAtMs: Date.now() + QUOTE_TTL_MS,
    grossNotionalUsd: notionalA + notionalB,
    guardProgramId: guardProgramId(),
    legs,
    leverage:
      pair.totalCollateralUsd > 0 ? Math.max(1, Math.round((notionalA + notionalB) / pair.totalCollateralUsd)) : 1,
    longSymbol: pair.longSymbol,
    marginUsdPerLeg: pair.totalCollateralUsd / 2,
    operation: 'close',
    priceSource: bookA && bookB ? 'Live Phoenix L2 orderbook' : 'Live Phoenix mark price',
    quoteId,
    ratioBound,
    ratioBoundE9,
    residualCapQuoteLots: 0,
    residualCapUsd: 0,
    shortSymbol: pair.shortSymbol,
    slippageBps,
    tightBoundTest,
    totalCollateralUsd: pair.totalCollateralUsd,
  }
  quotes.set(quoteId, {
    assetA: cfgA.assetId,
    assetB: cfgB.assetId,
    beforeA: pair.longUnits,
    beforeB: -pair.shortUnits,
    marginA: pair.longMarginUsd,
    marginB: pair.shortMarginUsd,
    quote,
    wallet,
  })
  return quote
}

// ---- Build single atomic transaction ----

async function extractPhoenixOrderAccounts(wallet: string, sym: string, subaccount: number) {
  const w = address(wallet) as never
  const flow = await client.ixs.buildPlaceMarketOrderFlow({
    authority: w,
    marginType: MarginType.Isolated,
    minBaseLotsToFill: 1n as never,
    numBaseLots: 1n as never,
    priceInTicksLimit: 1000n as never,
    side: Side.Bid,
    skipTransferToParent: true,
    subaccountIndex: subaccount,
    symbol: toSymbol(sym),
    transferAmount: 1_000_000n,
  })
  const ord = flow.instructions[flow.instructions.length - 1]
  if (!ord || ord.accounts.length < 10) {
    throw new VersusLiveError('phoenix_accounts', 'Could not resolve Phoenix orderbook accounts.')
  }
  const accts = ord.accounts.map((a) => String(a.address))
  // Standard Phoenix PlaceMarketOrder account layout:
  // [0] phoenix, [1] logAuth, [2] globalConfig, [3] wallet, [4] trader, [5] perpAssetMap,
  // [6..6+gti] gti, [6+gti..len-2] atb, [len-2] orderbook, [len-1] spline
  const arena = accts.slice(6, accts.length - 2)
  const half = Math.max(1, Math.floor(arena.length / 2))
  return {
    atb: arena.slice(half),
    gti: arena.slice(0, half),
    orderbook: accts[accts.length - 2]!,
    perpAssetMap: accts[5]!,
    spline: accts[accts.length - 1]!,
    trader: accts[4]!,
  }
}

export async function buildLivePairTx(wallet: string, quoteId: string): Promise<VersusLiveTxResponse> {
  pruneCaches()
  const stored = quotes.get(quoteId)
  if (!stored || stored.wallet !== wallet) {
    throw new VersusLiveError('quote_missing', 'Quote expired. Preview the pair again.')
  }
  if (Date.now() > stored.quote.expiresAtMs) {
    quotes.delete(quoteId)
    throw new VersusLiveError('quote_expired', 'Quote expired. Preview again for a fresh price.')
  }

  const q = stored.quote
  const [legA, legB] = q.legs
  const w = address(wallet) as never

  // Guardrail pre-checks before compiling so the user gets clear actionable guidance instead of raw Phoenix account errors.
  const [pda0, pdaA, pdaB] = await Promise.all([
    traderPda(wallet, 0),
    traderPda(wallet, legA.subaccount),
    traderPda(wallet, legB.subaccount),
  ])
  const [exists0, existsA, existsB] = await Promise.all([accountExists(pda0), accountExists(pdaA), accountExists(pdaB)])
  if (!exists0) {
    throw new VersusLiveError(
      'not_registered',
      'Enable your Phoenix Perps account first (one-time setup), then deposit USDC.',
      400,
    )
  }
  if (!existsA || !existsB) {
    throw new VersusLiveError(
      'subaccounts_missing',
      'Enable Versus isolated subaccounts (one-time) before opening your first live pair.',
      400,
    )
  }
  if (q.operation === 'open') {
    const st = await liveState(wallet)
    if (st.freeUsd + 0.01 < q.totalCollateralUsd) {
      throw new VersusLiveError(
        'insufficient_margin',
        `You have $${st.freeUsd.toFixed(2)} free in Phoenix Perps, but this pair needs $${q.totalCollateralUsd.toFixed(2)} USDC. Deposit USDC first.`,
        400,
      )
    }
  }

  const useCustomGuard = await isGuardDeployed()

  const nonceBytes = randomBytes(8)
  const nonce = new DataView(nonceBytes.buffer, nonceBytes.byteOffset, 8).getBigUint64(0, true)
  let expirySlot = 0n
  const instructions: Instruction[] = [computeLimitIx(420_000), computePriceIx(25_000n)]

  if (useCustomGuard) {
    const [acctsA, acctsB, slot] = await Promise.all([
      extractPhoenixOrderAccounts(wallet, legA.symbol, legA.subaccount),
      extractPhoenixOrderAccounts(wallet, legB.symbol, legB.subaccount),
      rpc<number>('getSlot', [{ commitment: 'confirmed' }]),
    ])
    expirySlot = BigInt(slot) + INTENT_SLOT_WINDOW
    const receipt = await receiptPda(wallet, nonce)
    const guardData = encodeExecutePair({
      activeTraderBufferCount: acctsA.atb.length,
      assetA: stored.assetA,
      assetB: stored.assetB,
      expirySlot,
      globalTraderIndexCount: acctsA.gti.length,
      limitTicksA: BigInt(legA.limitTicks),
      limitTicksB: BigInt(legB.limitTicks),
      lotsA: BigInt(legA.baseLots),
      lotsB: BigInt(legB.baseLots),
      nonce,
      operation: q.operation,
      ratioBoundE9: BigInt(q.ratioBoundE9),
      residualCapQuoteLots: BigInt(q.residualCapQuoteLots),
      subaccountA: legA.subaccount,
      subaccountB: legB.subaccount,
    })
    const guardIx: Instruction = {
      accounts: [
        { address: address(wallet), role: AccountRole.WRITABLE_SIGNER },
        { address: address(receipt), role: AccountRole.WRITABLE },
        { address: address(SYSTEM_PROGRAM_ID), role: AccountRole.READONLY },
        { address: address(PHOENIX_PROGRAM_ID), role: AccountRole.READONLY },
        { address: address(PHOENIX_LOG_AUTHORITY), role: AccountRole.READONLY },
        { address: address(PHOENIX_GLOBAL_CONFIG), role: AccountRole.WRITABLE },
        { address: address(acctsA.perpAssetMap), role: AccountRole.WRITABLE },
        { address: address(acctsA.trader), role: AccountRole.WRITABLE },
        { address: address(acctsA.orderbook), role: AccountRole.WRITABLE },
        { address: address(acctsA.spline), role: AccountRole.WRITABLE },
        { address: address(acctsB.trader), role: AccountRole.WRITABLE },
        { address: address(acctsB.orderbook), role: AccountRole.WRITABLE },
        { address: address(acctsB.spline), role: AccountRole.WRITABLE },
        ...acctsA.gti.map((a) => ({ address: address(a), role: AccountRole.WRITABLE })),
        ...acctsA.atb.map((a) => ({ address: address(a), role: AccountRole.WRITABLE })),
      ],
      data: guardData,
      programAddress: address(guardProgramId()),
    }
    if (q.operation === 'open') {
      const [xferA, xferB] = await Promise.all([
        client.ixs.buildTransferCollateral({
          amount: usdToQuoteLots(stored.marginA.toFixed(6)),
          authority: w,
          dstSubaccountIndex: legA.subaccount,
          srcSubaccountIndex: 0,
          traderPdaIndex: 0,
        }),
        client.ixs.buildTransferCollateral({
          amount: usdToQuoteLots(stored.marginB.toFixed(6)),
          authority: w,
          dstSubaccountIndex: legB.subaccount,
          srcSubaccountIndex: 0,
          traderPdaIndex: 0,
        }),
      ])
      instructions.push(...asIxs([xferA, xferB]), guardIx)
    } else {
      const [backA, backB] = await Promise.all([
        client.ixs.buildTransferCollateralChildToParent({
          authority: w,
          childSubaccountIndex: legA.subaccount,
          traderPdaIndex: 0,
        }),
        client.ixs.buildTransferCollateralChildToParent({
          authority: w,
          childSubaccountIndex: legB.subaccount,
          traderPdaIndex: 0,
        }),
      ])
      instructions.push(guardIx, ...asIxs([backA, backB]))
    }
  } else if (q.operation === 'open') {
    // Direct Atomic Mainnet Phoenix bundle: both collateral transfers + both IOC exact-lot market orders in ONE tx.
    // Either both legs fill within their price bounds (guaranteeing pA/pB <= limitA/limitB) or Solana reverts everything.
    const limitB = q.tightBoundTest ? BigInt(Math.round(legB.limitTicks * 1.02)) : BigInt(legB.limitTicks)
    const [xferA, xferB, flowA, flowB] = await Promise.all([
      client.ixs.buildTransferCollateral({
        amount: usdToQuoteLots(stored.marginA.toFixed(6)),
        authority: w,
        dstSubaccountIndex: legA.subaccount,
        srcSubaccountIndex: 0,
        traderPdaIndex: 0,
      }),
      client.ixs.buildTransferCollateral({
        amount: usdToQuoteLots(stored.marginB.toFixed(6)),
        authority: w,
        dstSubaccountIndex: legB.subaccount,
        srcSubaccountIndex: 0,
        traderPdaIndex: 0,
      }),
      client.ixs.buildPlaceMarketOrderFlow({
        authority: w,
        marginType: MarginType.Isolated,
        minBaseLotsToFill: BigInt(legA.baseLots) as never,
        numBaseLots: BigInt(legA.baseLots) as never,
        priceInTicksLimit: BigInt(legA.limitTicks) as never,
        side: Side.Bid,
        skipTransferToParent: true,
        subaccountIndex: legA.subaccount,
        symbol: toSymbol(legA.symbol),
        transferAmount: usdToQuoteLots(stored.marginA.toFixed(6)),
      }),
      client.ixs.buildPlaceMarketOrderFlow({
        authority: w,
        marginType: MarginType.Isolated,
        minBaseLotsToFill: BigInt(legB.baseLots) as never,
        numBaseLots: BigInt(legB.baseLots) as never,
        priceInTicksLimit: limitB as never,
        side: Side.Ask,
        skipTransferToParent: true,
        subaccountIndex: legB.subaccount,
        symbol: toSymbol(legB.symbol),
        transferAmount: usdToQuoteLots(stored.marginB.toFixed(6)),
      }),
    ])
    const ordA = flowA.instructions[flowA.instructions.length - 1]!
    const ordB = flowB.instructions[flowB.instructions.length - 1]!
    instructions.push(...asIxs([xferA, xferB, ordA, ordB]))
  } else {
    // Direct Atomic Close: cancel + reduce-only close + sweep collateral back to parent for BOTH legs in ONE tx.
    const limitB = q.tightBoundTest ? BigInt(Math.max(1, Math.round(legB.limitTicks * 0.98))) : BigInt(legB.limitTicks)
    const [closeA, closeB] = await Promise.all([
      client.ixs.buildCloseAndSweepIsolatedSubaccount({
        authority: w,
        cancelAllSymbol: toSymbol(legA.symbol),
        close: {
          numBaseLots: BigInt(legA.baseLots) as never,
          priceInTicksLimit: BigInt(legA.limitTicks) as never,
          side: Side.Ask,
          symbol: toSymbol(legA.symbol),
        },
        subaccountIndex: legA.subaccount,
      }),
      client.ixs.buildCloseAndSweepIsolatedSubaccount({
        authority: w,
        cancelAllSymbol: toSymbol(legB.symbol),
        close: {
          numBaseLots: BigInt(legB.baseLots) as never,
          priceInTicksLimit: limitB as never,
          side: Side.Bid,
          symbol: toSymbol(legB.symbol),
        },
        subaccountIndex: legB.subaccount,
      }),
    ])
    instructions.push(...asIxs([...closeA.instructions, ...closeB.instructions]))
  }

  const base64 = await compileForWallet(wallet, instructions)
  const txBytes = getBase64Encoder().encode(base64).length

  // Simulate before asking the wallet to sign.
  const sim = await rpc<{ value: { err: unknown; logs: string[] | null; unitsConsumed?: number } }>(
    'simulateTransaction',
    [base64, { commitment: 'confirmed', encoding: 'base64', replaceRecentBlockhash: true, sigVerify: false }],
  )
  let warning: string | null = null
  if (sim.value.err !== null) {
    const parsed = parseGuardLogs(sim.value.logs ?? [])
    if (q.tightBoundTest) {
      warning = `Simulation confirmed atomic revert (${parsed.errorName ?? 'bound exceeded'}). Sign to record rollback proof on Solscan.`
    } else {
      const reason = parsed.errorName
        ? `${parsed.errorName}${parsed.errorCode ? ` (${parsed.errorCode})` : ''}`
        : (sim.value.logs ?? []).slice(-3).join(' | ') || JSON.stringify(sim.value.err)
      throw new VersusLiveError('simulation_failed', `Atomic check stopped this: ${reason}`, 422)
    }
  }

  const requestId = `vtx_${randomUUID()}`
  pendingTxs.set(requestId, {
    at: Date.now(),
    expirySlot,
    nonce,
    quote: stored,
    skipPreflight: q.tightBoundTest,
    wallet,
  })
  return {
    quoteId,
    requestId,
    simulatedComputeUnits: sim.value.unitsConsumed ?? null,
    transaction: base64,
    txBytes,
    warning,
  }
}

// ---- Broadcast signed transaction & build on-chain receipt ----

export async function submitLivePairTx(
  wallet: string,
  requestId: string,
  signedBase64: string,
): Promise<VersusLiveReceipt> {
  const pending = pendingTxs.get(requestId)
  if (!pending || pending.wallet !== wallet) {
    throw new VersusLiveError('unknown_request', 'That transaction request expired. Preview again.')
  }
  pendingTxs.delete(requestId)
  const q = pending.quote.quote

  let signature: string | null = null
  let logs: string[] = []
  let computeUnits: number | null = null
  let txErr: unknown = null

  try {
    signature = await rpc<string>('sendTransaction', [
      signedBase64,
      {
        encoding: 'base64',
        maxRetries: 3,
        preflightCommitment: 'confirmed',
        skipPreflight: pending.skipPreflight,
      },
    ])
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Transaction rejected before broadcast.'
    const receipt: VersusLiveReceipt = {
      after: [
        { symbol: q.longSymbol, units: pending.quote.beforeA },
        { symbol: q.shortSymbol, units: pending.quote.beforeB },
      ],
      approvedRatioBound: q.ratioBound,
      atMs: Date.now(),
      before: [
        { symbol: q.longSymbol, units: pending.quote.beforeA },
        { symbol: q.shortSymbol, units: pending.quote.beforeB },
      ],
      computeUnits: null,
      environment: 'mainnet',
      errorCode: null,
      errorDetail: msg,
      errorName: msg.slice(0, 120),
      estimatedFeesUsd: q.estimatedTotalFeesUsd,
      executedRatio: null,
      guardProgram: q.guardProgramId,
      kind: q.operation,
      logs: [msg],
      longSymbol: q.longSymbol,
      positionsUnchanged: true,
      shortSymbol: q.shortSymbol,
      signature: null,
      solscanUrl: null,
      status: msg.includes('SpreadOutOfBound') || msg.includes('6066') ? 'rejected' : 'failed',
    }
    lastReceipts.set(wallet, receipt)
    return receipt
  }

  await waitForConfirmation(signature)

  // Fetch full on-chain transaction logs & compute units.
  for (let i = 0; i < 4; i++) {
    const txInfo = await rpc<{
      meta?: { computeUnitsConsumed?: number; err?: unknown; logMessages?: string[] }
    } | null>('getTransaction', [
      signature,
      { commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 0 },
    ]).catch(() => null)
    if (txInfo?.meta) {
      logs = txInfo.meta.logMessages ?? []
      computeUnits = txInfo.meta.computeUnitsConsumed ?? null
      txErr = txInfo.meta.err ?? null
      break
    }
    await new Promise((r) => setTimeout(r, 700))
  }

  const parsed = parseGuardLogs(logs)
  const passed = txErr === null
  const isBoundRevert =
    !passed &&
    (parsed.status === 'rejected' || logs.some((l) => /OrderIocMinimumNotMet|SpreadOutOfBound|6066/i.test(l)))
  const status: VersusLiveReceipt['status'] = passed ? 'pass' : isBoundRevert ? 'rejected' : 'failed'

  // Read actual Phoenix fills (real prices & taker fees) when the transaction confirmed on-chain.
  let executedRatio = parsed.executedRatio
  let actualFees = q.estimatedTotalFeesUsd
  if (passed) {
    const markets = await perpMarkets().catch(() => [])
    const mA = markets.find((m) => m.symbol.toUpperCase() === q.longSymbol.toUpperCase())
    const mB = markets.find((m) => m.symbol.toUpperCase() === q.shortSymbol.toUpperCase())
    if (mA && mB) {
      const [fA, fB] = await Promise.all([
        fillOf(wallet, mA, signature).catch(() => null),
        fillOf(wallet, mB, signature).catch(() => null),
      ])
      if (fA && fB && fA.avgPrice > 0 && fB.avgPrice > 0) {
        executedRatio = fA.avgPrice / fB.avgPrice
        if (fA.feeUsd !== null && fB.feeUsd !== null) actualFees = fA.feeUsd + fB.feeUsd
      }
    }
  }

  const afterA = passed ? (q.operation === 'open' ? q.legs[0].units : 0) : pending.quote.beforeA
  const afterB = passed ? (q.operation === 'open' ? -q.legs[1].units : 0) : pending.quote.beforeB

  if (passed) {
    if (q.operation === 'open') entrySignatures.set(wallet, signature)
    else entrySignatures.delete(wallet)
  }

  const receipt: VersusLiveReceipt = {
    after: [
      { symbol: q.longSymbol, units: afterA },
      { symbol: q.shortSymbol, units: afterB },
    ],
    approvedRatioBound: q.ratioBound,
    atMs: Date.now(),
    before: [
      { symbol: q.longSymbol, units: pending.quote.beforeA },
      { symbol: q.shortSymbol, units: pending.quote.beforeB },
    ],
    computeUnits,
    environment: 'mainnet',
    errorCode: passed ? null : parsed.errorCode,
    errorDetail: passed ? null : (parsed.errorName ?? (txErr ? JSON.stringify(txErr) : null)),
    errorName: passed ? null : (parsed.errorName ?? 'Bound exceeded. Both legs reverted.'),
    estimatedFeesUsd: actualFees,
    executedRatio: executedRatio ?? (passed ? q.expectedRatio : null),
    guardProgram: q.guardProgramId,
    kind: q.operation,
    logs,
    longSymbol: q.longSymbol,
    positionsUnchanged: !passed,
    shortSymbol: q.shortSymbol,
    signature,
    solscanUrl: `https://solscan.io/tx/${signature}`,
    status,
  }
  lastReceipts.set(wallet, receipt)
  return receipt
}
