import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'

import type {
  ChartResponse,
  PerpAccountResponse,
  PerpBookResponse,
  PerpMarketsResponse,
  PerpMarketView,
  PerpOpenQuote,
  PerpRiskPlan,
  PerpRiskPreview,
  PerpPrefsView,
  PerpShadowReport,
  PerpShadowResponse,
  PerpSubmitResult,
  PerpTxResponse,
} from '../api-types'
import { fail, upstreamDown } from '../http'
import { lossLimitReached } from '../rules/loss-limit'
import {
  entryDrifted,
  estimateFundingHoldCost,
  formatPerpBook,
  parseRiskRequest,
  sizeRiskOrder,
  type RiskRequest,
} from '../rules/perp-risk'
import { bookOf } from '../services/practice-store'
import { advisePerps, scorePerpShadow, type PerpShadowRecord } from '../rules/perp-shadow'
import {
  CONFIRM_LEVERAGE,
  FEE_BUDGETS,
  feeBudgetCheck,
  fundingAlert,
  istMonthStart,
  MAX_MARGIN_USD,
  MIN_MARGIN_USD,
  MODE_RULES,
  MODES,
  planOrder,
  stopBeforeLiquidation,
  type PerpMode,
  type PerpSide,
} from '../rules/perps'
import { perpLogos } from '../services/coingecko/rest'
import { waitForConfirmation } from '../services/jupiter-build'
import { USDC_MINT } from '../services/jupiter'
import { addAlert, pushTokenOf } from '../services/alert-store'
import { perpPrefsOf, setPerpPrefs } from '../services/perp-prefs'
import { beginCapture, commitCapture } from '../services/perp-shadow-engine'
import { perpShadowsOf } from '../services/perp-shadow-store'
import { allPerpWallets, logPerp, perpLogsOf } from '../services/perp-store'
import {
  accountView,
  bookNow,
  buildCancel,
  buildClose,
  buildDeposit,
  buildLimitOpen,
  buildOpen,
  buildRegister,
  buildWithdraw,
  isCandleRange,
  perpCandles,
  perpMarket,
  perpMarkets,
  PhoenixInputError,
  printsBetween,
  sendRegister,
  traderState,
  type PerpMarket,
} from '../services/phoenix'
import { sendPush } from '../services/push'
import { solBalanceLamports, tokenBalanceRaw } from '../services/solana-rpc'
import { notifyTransaction } from '../services/tx-notify'
import { tradesOf } from '../services/trade-store'
import { sendSigned } from '../services/transfer-build'
import { findUser } from '../services/user-store'
import { walletFromRequest } from './auth'

export const perps = new Hono()

const LIFETIME_MS = 60_000
/** Phoenix RegisterTrader creates a trader PDA (~14.13M lamports rent) plus tx fee & wallet rent-exempt minimum. */
const MIN_REGISTER_LAMPORTS = 16_000_000n

interface Pending {
  at: number
  title: string
  usd: number | null
  wallet: string
  /** Deposits and withdrawals: how the free USDC should move, to reconcile after the chain confirms. */
  freeBefore?: number | null
  freeDelta?: number
}
/** Built transactions waiting for the wallet; the title is logged to History once the chain confirms. */
const pending = new Map<string, Pending>()

function remember(id: string, entry: Omit<Pending, 'at'>): string {
  const now = Date.now()
  for (const [key, e] of pending) if (now - e.at > 10 * 60_000) pending.delete(key)
  pending.set(id, { ...entry, at: now })
  return id
}

const view = (m: PerpMarket, logos: Record<string, string | null>): PerpMarketView => ({
  change24hPct: m.change24hPct,
  imageUrl: logos[m.symbol] ?? null,
  fundingIntervalHours: m.fundingIntervalHours,
  fundingPerInterval: m.fundingPerInterval,
  isolatedOnly: m.isolatedOnly,
  maintenancePct: m.maintenancePct,
  makerFee: m.makerFee,
  markPrice: m.markPrice,
  maxLeverage: m.maxLeverage,
  name: m.name,
  openInterestUsd: m.openInterestUsd,
  status: m.status,
  symbol: m.symbol,
  takerFee: m.takerFee,
  volume24hUsd: m.volume24hUsd,
})

const fmt = (n: number) => (n >= 100 ? n.toFixed(2) : n.toPrecision(4))
const isMode = (v: unknown): v is PerpMode => v === 'protect' || v === 'smart' || v === 'pro'
const isSide = (v: unknown): v is PerpSide => v === 'long' || v === 'short'
const priceOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)

function phoenixDown(c: Parameters<typeof upstreamDown>[0], error: unknown) {
  if (error instanceof PhoenixInputError) return fail(c, 422, 'bad_order', error.message)
  console.error('phoenix failed', error)
  const errObj = error as { body?: { error?: string; message?: string }; code?: string; message?: string } | null
  const text = [errObj?.message, errObj?.code, errObj?.body?.error, errObj?.body?.message].filter(Boolean).join(' ')
  if (/region|restricted|not available/i.test(text)) {
    return fail(c, 403, 'region', 'Phoenix is not available in your region.')
  }
  if (/Custom\(1\)|insufficient|Attempt to debit/i.test(text)) {
    return fail(
      c,
      409,
      'low_sol',
      'Not enough SOL for the one-time Phoenix account rent (~0.02 SOL) and network fee. Add a little SOL and try again.',
    )
  }
  if (/transaction_simulation_failed/i.test(text)) {
    return fail(
      c,
      422,
      'bad_order',
      'Phoenix rejected this transaction during simulation. Check your SOL/USDC balance and try again.',
    )
  }
  return upstreamDown(c)
}

/** Phoenix fees this month (IST): verified fills where Pulse has them, size × taker fee where not yet verified. */
function feesThisMonth(wallet: string, now: number): number {
  const from = istMonthStart(now)
  return perpShadowsOf(wallet)
    .filter((r) => r.arrival.at >= from)
    .reduce(
      (sum, r) => sum + (typeof r.actual === 'object' ? r.actual.feeUsd : r.size * r.arrival.mid * r.fees.taker),
      0,
    )
}

const prefsView = (wallet: string): PerpPrefsView => ({ ...perpPrefsOf(wallet), budgets: [...FEE_BUDGETS] })

perps.get('/perps/candles', async (c) => {
  const symbol = c.req.query('symbol') ?? ''
  const range = c.req.query('tf') ?? '1h'
  if (!isCandleRange(range)) return fail(c, 400, 'bad_range', 'Unknown chart range.')
  try {
    const market = await perpMarket(symbol)
    if (!market) return fail(c, 404, 'unknown_market', 'Unknown Phoenix market.')
    const candles = await perpCandles(market.symbol, range)
    return c.json({ candles, range, updatedAt: new Date().toISOString() } satisfies ChartResponse)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

/** T6: Live L2 order book + recent prints for a Phoenix perp market (1s cache). */
const perpBookCache = new Map<string, { at: number; value: PerpBookResponse }>()

perps.get('/perps/book/:symbol', async (c) => {
  const symbol = c.req.param('symbol').trim()
  const key = symbol.toLowerCase()
  const hit = perpBookCache.get(key)
  if (hit && Date.now() - hit.at < 1_000) return c.json(hit.value)
  try {
    const market = await perpMarket(symbol)
    if (!market) return fail(c, 404, 'unknown_market', 'Unknown Phoenix market.')
    const now = Date.now()
    const [book, fills] = await Promise.all([
      bookNow(market).catch(() => null),
      printsBetween(market.symbol, now - 30 * 60_000, now).catch(() => ({ complete: false, prints: [] })),
    ])
    const value = formatPerpBook(market.symbol, book, fills.prints, now)
    perpBookCache.set(key, { at: now, value })
    return c.json(value)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

perps.get('/perps/markets', async (c) => {
  try {
    const markets = await perpMarkets()
    const logos = await perpLogos(markets.map((m) => m.symbol))
    return c.json({
      confirmLeverage: CONFIRM_LEVERAGE,
      markets: markets.map((m) => view(m, logos)),
      maxMarginUsd: MAX_MARGIN_USD,
      minMarginUsd: MIN_MARGIN_USD,
      modes: MODES,
      updatedAt: new Date().toISOString(),
    } satisfies PerpMarketsResponse)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

export async function accountFor(wallet: string, mode: PerpMode): Promise<PerpAccountResponse> {
  const [state, markets, usdcRaw] = await Promise.all([
    traderState(wallet),
    perpMarkets(),
    tokenBalanceRaw(wallet, USDC_MINT).catch(() => null),
  ])
  const a = accountView(state, markets)
  return {
    feesThisMonthUsd: feesThisMonth(wallet, Date.now()),
    freeUsd: a.freeUsd,
    orders: a.orders,
    positions: a.positions.map(({ baseLots: _lots, ...p }) => {
      const m = markets.find((x) => x.symbol.toLowerCase() === p.symbol.toLowerCase())
      const f = m ? fundingAlert(mode, p, m.fundingPerInterval, m.fundingIntervalHours, m.markPrice) : null
      const notional = Math.abs(p.size) * (p.markPrice ?? m?.markPrice ?? p.entryPrice)
      const fundingEstimate = m
        ? estimateFundingHoldCost({
            fundingIntervalHours: m.fundingIntervalHours,
            fundingPerInterval: m.fundingPerInterval,
            notionalUsd: notional,
            side: p.side,
          })
        : null
      return { ...p, funding: f, fundingEstimate }
    }),
    prefs: prefsView(wallet),
    registered: a.registered,
    walletUsdc: usdcRaw === null ? null : Number(usdcRaw) / 1e6,
  }
}

perps.get('/perps/account', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  const mode = isMode(c.req.query('mode')) ? (c.req.query('mode') as PerpMode) : 'protect'
  try {
    return c.json(await accountFor(wallet, mode))
  } catch (error) {
    return phoenixDown(c, error)
  }
})

perps.put('/perps/prefs', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  const body = (await c.req.json().catch(() => null)) as { execution?: unknown; feeBudgetUsd?: unknown } | null
  const patch: Parameters<typeof setPerpPrefs>[1] = {}
  if (body?.execution === 'market' || body?.execution === 'limit') patch.execution = body.execution
  if (body?.feeBudgetUsd === null) patch.feeBudgetUsd = null
  else if (typeof body?.feeBudgetUsd === 'number') {
    if (!(FEE_BUDGETS as readonly number[]).includes(body.feeBudgetUsd)) {
      return fail(c, 400, 'bad_budget', `Choose ${FEE_BUDGETS.map((b) => `$${b}`).join(', ')} or no budget.`)
    }
    patch.feeBudgetUsd = body.feeBudgetUsd
  }
  setPerpPrefs(wallet, patch)
  return c.json(prefsView(wallet))
})

/** First time only: the wallet signs as fee payer, then Phoenix co-signs as onboarder and sends it. */
perps.post('/perps/register/build', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  try {
    const sol = await solBalanceLamports(wallet).catch(() => null)
    if (sol !== null && sol < MIN_REGISTER_LAMPORTS) {
      return fail(
        c,
        409,
        'low_sol',
        `Opening your Phoenix perps account needs about 0.02 SOL (one-time Solana account rent + fee). Your wallet has ${(Number(sol) / 1e9).toFixed(4)} SOL — add a little SOL and try again.`,
      )
    }
    const transaction = await buildRegister(wallet)
    return c.json({
      requestId: remember(randomUUID(), { title: 'Opened a Phoenix perps account', usd: null, wallet }),
      transaction,
    } satisfies PerpTxResponse)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

perps.post('/perps/register/send', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  const body = (await c.req.json().catch(() => null)) as { requestId?: unknown; signedTransaction?: unknown } | null
  if (typeof body?.signedTransaction !== 'string') return fail(c, 400, 'bad_request', 'Missing signed transaction.')
  try {
    const signature = await sendRegister(wallet, body.signedTransaction)
    const landed = await waitForConfirmation(signature)
    // Reconcile: the account must now exist on Phoenix.
    const registered = landed ? (await traderState(wallet).catch(() => null))?.snapshot.subaccounts.length : 0
    if (landed) {
      logPerp({ at: Date.now(), signature, title: 'Opened a Phoenix perps account', usd: null, wallet })
      notifyTransaction({
        caption: 'Your Phoenix perps account is ready for trading.',
        mint: 'PERPS',
        screen: 'perps',
        signature,
        symbol: 'PERPS',
        title: 'Perps trading enabled',
        wallet,
      })
    }
    return c.json({
      message:
        landed === false
          ? 'Phoenix could not open the account. Nothing was charged except the network fee.'
          : landed && !registered
            ? 'Confirmed on chain, but Phoenix does not show the account yet. Refresh in a minute.'
            : null,
      reconciled: landed ? Boolean(registered) : null,
      signature,
      status: landed === true ? 'success' : landed === false ? 'failed' : 'unknown',
    } satisfies PerpSubmitResult)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

async function amountFrom(c: { req: { json: () => Promise<unknown> } }) {
  const body = (await c.req.json().catch(() => null)) as { amountUsd?: unknown } | null
  const usd = typeof body?.amountUsd === 'number' ? Math.floor(body.amountUsd * 100) / 100 : Number.NaN
  return Number.isFinite(usd) && usd >= 1 && usd <= 50_000 ? usd : null
}

perps.post('/perps/deposit/build', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  const usd = await amountFrom(c)
  if (usd === null) return fail(c, 400, 'bad_amount', 'Choose an amount between $1 and $50,000.')
  try {
    const usdc = Number(await tokenBalanceRaw(wallet, USDC_MINT)) / 1e6
    if (usdc < usd) return fail(c, 409, 'low_usdc', `Your wallet has ${usdc.toFixed(2)} USDC.`)
    const before = accountView(await traderState(wallet), []).freeUsd
    const transaction = await buildDeposit(wallet, usd)
    return c.json({
      requestId: remember(randomUUID(), {
        freeBefore: before,
        freeDelta: usd,
        title: `Added ${usd.toFixed(2)} USDC to Phoenix`,
        usd,
        wallet,
      }),
      transaction,
    } satisfies PerpTxResponse)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

perps.post('/perps/withdraw/build', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  const usd = await amountFrom(c)
  if (usd === null) return fail(c, 400, 'bad_amount', 'Choose an amount between $1 and $50,000.')
  try {
    const a = accountView(await traderState(wallet), await perpMarkets())
    if (a.freeUsd !== null && usd > a.freeUsd + 1e-6) {
      return fail(c, 409, 'low_free', `You can withdraw up to ${a.freeUsd.toFixed(2)} USDC right now.`)
    }
    const transaction = await buildWithdraw(wallet, usd)
    return c.json({
      requestId: remember(randomUUID(), {
        freeBefore: a.freeUsd,
        freeDelta: -usd,
        title: `Withdrew ${usd.toFixed(2)} USDC from Phoenix`,
        usd,
        wallet,
      }),
      transaction,
    } satisfies PerpTxResponse)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

type EntryResult =
  | { ok: true; entry: number; limitPrice: number | null }
  | { ok: false; status: 409 | 422 | 503; code: string; message: string }

/**
 * The price a Risk-first order is sized from: the live mark for a market order, the resting price for a limit order
 * (the best bid or ask when Pulse places it post-only).
 */
async function entryFor(
  market: PerpMarket,
  side: PerpSide,
  execution: 'market' | 'limit',
  explicitLimit: number | null,
): Promise<EntryResult> {
  if (execution === 'market') return { entry: market.markPrice, limitPrice: null, ok: true }
  if (explicitLimit !== null) return { entry: explicitLimit, limitPrice: explicitLimit, ok: true }
  const book = await bookNow(market)
  if (!book) {
    return {
      code: 'no_book',
      message: 'Phoenix’s order book could not be read, so Pulse cannot place a limit order.',
      ok: false,
      status: 503,
    }
  }
  const price = side === 'long' ? (book.bids[0]?.[0] ?? null) : (book.asks[0]?.[0] ?? null)
  if (price === null)
    return { code: 'no_book', message: 'The order book is empty on that side.', ok: false, status: 503 }
  return { entry: price, limitPrice: price, ok: true }
}

/** Sizing for a Risk-first request on this market, with the market's own fees, caps and price steps. */
function riskSizing(
  req: RiskRequest,
  a: {
    mode: PerpMode
    side: PerpSide
    market: PerpMarket
    entry: number
    execution: 'market' | 'limit'
    free: number | null
  },
) {
  return sizeRiskOrder(req, {
    baseLotsDecimals: a.market.baseLotsDecimals,
    entry: a.entry,
    execution: a.execution,
    freeCollateralUsd: a.free,
    maintenancePct: a.market.maintenancePct,
    makerFee: a.market.makerFee,
    mode: a.mode,
    side: a.side,
    takerFee: a.market.takerFee,
    tickSize: a.market.tickSize,
    venueMaxLeverage: a.market.maxLeverage,
  })
}

/**
 * Risk-first preview: the position, margin, leverage and fees for a planned loss, on current prices and the person's
 * current collateral. Nothing is built or reserved; the order itself is re-sized from fresh prices when it is built.
 */
perps.post('/perps/risk/preview', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  const raw = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const body: Record<string, unknown> | null = raw ? { ...raw, sizing: 'risk' } : null
  const symbol = typeof body?.symbol === 'string' ? body.symbol : ''
  const mode = isMode(body?.mode) ? body.mode : 'protect'
  const side = body?.side
  const req = parseRiskRequest(body)
  if (!symbol || !isSide(side) || req === null || req === 'invalid') {
    return fail(c, 400, 'bad_request', 'Choose a market, Long or Short, a planned loss and a stop-loss distance.')
  }
  const practiceOnly = body?.practice === true
  const explicitLimit = practiceOnly ? null : priceOrNull(body?.limitPrice)
  const execution =
    explicitLimit !== null
      ? 'limit'
      : !practiceOnly && MODE_RULES[mode].limitOrders
        ? perpPrefsOf(wallet).execution
        : 'market'
  try {
    const market = await perpMarket(symbol)
    if (!market) return fail(c, 404, 'no_market', 'Phoenix does not list this market.')
    const head = { drifted: null as boolean | null, markPrice: market.markPrice, symbol: market.symbol }
    const refused = (code: string, message: string) =>
      c.json({ ...head, code, maxPlannedLossUsd: null, message, ok: false } satisfies PerpRiskPreview)
    if (
      explicitLimit !== null &&
      (side === 'long' ? explicitLimit >= market.markPrice : explicitLimit <= market.markPrice)
    ) {
      return refused(
        'limit_crossed',
        `Live mark is already past $${fmt(explicitLimit)}, so this would not rest as a limit order.`,
      )
    }
    const entry = await entryFor(market, side, execution, explicitLimit)
    if (!entry.ok) return refused(entry.code, entry.message)
    let free: number | null
    if (practiceOnly) free = bookOf(wallet).cashUsd
    else {
      const a = accountView(await traderState(wallet), [market])
      free = a.registered ? a.freeUsd : null
    }
    const sized = riskSizing(req, { entry: entry.entry, execution, free, market, mode, side })
    // `compareTo` is the entry price of an order the person has already reviewed: say whether it has moved too far.
    const reviewed = (body?.compareTo as { entryPrice?: unknown } | undefined)?.entryPrice
    const drifted = typeof reviewed === 'number' ? entryDrifted(execution, reviewed, entry.entry, req.stopPct) : null
    return c.json({ ...head, ...sized, drifted } satisfies PerpRiskPreview)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

/** Check the order, ask Phoenix to build it, and summarise it for the person before they sign. */
perps.post('/perps/open/build', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const symbol = typeof body?.symbol === 'string' ? body.symbol : ''
  const mode = isMode(body?.mode) ? body.mode : 'protect'
  const side = body?.side
  if (!symbol || !isSide(side)) return fail(c, 400, 'bad_request', 'Choose a market and Long or Short.')
  const riskReq = parseRiskRequest(body)
  if (riskReq === 'invalid') return fail(c, 400, 'bad_request', 'Enter a planned loss and a stop-loss distance.')
  // A Risk-first order works out its own margin, leverage and exit prices below; anything sent for those is ignored.
  let marginUsd = typeof body?.marginUsd === 'number' ? Math.floor(body.marginUsd * 100) / 100 : Number.NaN
  let leverage = typeof body?.leverage === 'number' ? Math.floor(body.leverage * 10) / 10 : Number.NaN
  let takeProfit = riskReq ? null : priceOrNull(body?.takeProfit)
  let stopLoss = riskReq ? null : priceOrNull(body?.stopLoss)
  const explicitLimit = priceOrNull(body?.limitPrice)
  const prefs = perpPrefsOf(wallet)
  const execution = explicitLimit !== null ? 'limit' : MODE_RULES[mode].limitOrders ? prefs.execution : 'market'

  const limit = findUser(wallet)?.lossLimitUsd ?? null
  if (lossLimitReached(tradesOf(wallet), limit, Date.now())) {
    return fail(
      c,
      403,
      'loss_limit',
      'Daily loss limit reached. New positions resume at midnight. Closing still works.',
    )
  }

  try {
    const market = await perpMarket(symbol)
    if (!market) return fail(c, 404, 'no_market', 'Phoenix does not list this market.')
    if (explicitLimit !== null) {
      const resting = side === 'long' ? explicitLimit < market.markPrice : explicitLimit > market.markPrice
      if (!resting) {
        return fail(
          c,
          422,
          'limit_crossed',
          `Live mark is already past $${fmt(explicitLimit)} — review as a market order instead.`,
        )
      }
    }
    let accountMemo: ReturnType<typeof accountView> | null = null
    const accountNow = async () => (accountMemo ??= accountView(await traderState(wallet), [market]))
    let riskPlan: PerpRiskPlan | null = null
    let riskLimit: number | null = null
    let riskEntry: number | null = null
    if (riskReq) {
      // Risk-first: size the position from fresh prices and the person's free collateral, then let the very same
      // checks and build below run on the result, exactly as for a margin-first order.
      const entry = await entryFor(market, side, execution, explicitLimit)
      if (!entry.ok) return fail(c, entry.status, entry.code, entry.message)
      const a = await accountNow()
      if (!a.registered)
        return fail(c, 409, 'not_registered', 'Turn on perps trading first (Perps tab, one signature).')
      const sized = riskSizing(riskReq, { entry: entry.entry, execution, free: a.freeUsd, market, mode, side })
      if (!sized.ok) return fail(c, 422, sized.code, sized.message)
      riskPlan = sized.plan
      riskLimit = entry.limitPrice
      riskEntry = entry.entry
      marginUsd = sized.plan.marginUsd
      leverage = sized.plan.leverage
      stopLoss = sized.plan.stopLoss
      takeProfit = sized.plan.takeProfit
    }
    const plan = planOrder({
      leverage,
      marginUsd,
      mark: explicitLimit ?? riskEntry ?? market.markPrice,
      mode,
      quantity: riskPlan?.quantity,
      side,
      stopLoss,
      takeProfit,
      takerFee: market.takerFee,
      venueMaxLeverage: market.maxLeverage,
    })
    if (!plan.ok) return fail(c, 422, plan.code, plan.message)

    const nextFee = execution === 'limit' ? plan.notionalUsd * market.makerFee : plan.feeUsd
    const budget = feeBudgetCheck(mode, prefs.feeBudgetUsd, feesThisMonth(wallet, Date.now()), nextFee)
    if (budget.status === 'block') return fail(c, 403, 'fee_budget', `${budget.message} Protect mode stops here.`)

    const a = await accountNow()
    if (!a.registered) return fail(c, 409, 'not_registered', 'Turn on perps trading first (Perps tab, one signature).')
    if (a.freeUsd !== null && a.freeUsd < marginUsd + nextFee) {
      return fail(
        c,
        409,
        'low_free',
        `Add USDC to Phoenix first: ${a.freeUsd.toFixed(2)} is free, this needs about ${(marginUsd + nextFee).toFixed(2)}.`,
      )
    }

    const requestId = randomUUID()
    const args = {
      marginUsd,
      market,
      quantity: plan.quantity,
      side,
      stopLoss,
      takeProfit,
      wallet,
      worstPrice: plan.worstPrice,
    }
    let transaction: string
    let liquidationPrice: number | null = null
    let limitPrice: number | null = null
    let shadowed = false
    if (execution === 'limit') {
      if (explicitLimit !== null || riskLimit !== null) {
        limitPrice = (explicitLimit ?? riskLimit) as number
      } else {
        // Post-only at the best bid (long) or best ask (short): it can only add liquidity.
        const book = await bookNow(market)
        if (!book)
          return fail(c, 503, 'no_book', 'Phoenix’s order book could not be read, so Pulse cannot place a limit order.')
        limitPrice = side === 'long' ? (book.bids[0]?.[0] ?? null) : (book.asks[0]?.[0] ?? null)
        if (limitPrice === null) return fail(c, 503, 'no_book', 'The order book is empty on that side.')
      }
      transaction = await buildLimitOpen({ ...args, price: limitPrice })
    } else {
      const built = await buildOpen(args)
      transaction = built.transaction
      liquidationPrice = built.liquidationPrice
      shadowed = await beginCapture(requestId, {
        kind: 'open',
        market,
        side: side === 'long' ? 'buy' : 'sell',
        size: plan.quantity,
        wallet,
      })
    }
    if (stopLoss !== null && liquidationPrice !== null && !stopBeforeLiquidation(side, stopLoss, liquidationPrice)) {
      return fail(
        c,
        422,
        'stop_past_liquidation',
        `Your stop-loss is past the liquidation price ($${fmt(liquidationPrice)}). Move it closer or use less leverage.`,
      )
    }
    const title =
      execution === 'limit'
        ? `Limit ${side} ${market.symbol} ${leverage}x at $${fmt(limitPrice ?? 0)} with $${marginUsd.toFixed(2)}`
        : `${side === 'long' ? 'Long' : 'Short'} ${market.symbol} ${leverage}x with $${marginUsd.toFixed(2)}`
    remember(requestId, { title, usd: marginUsd, wallet })
    return c.json({
      execution,
      expiresAt: Date.now() + LIFETIME_MS,
      feeBudgetWarning: budget.status === 'warn' ? budget.message : null,
      feeUsd: nextFee,
      fundingIntervalHours: market.fundingIntervalHours,
      fundingPerInterval: market.fundingPerInterval,
      leverage,
      limitPrice,
      liquidationPrice,
      marginUsd,
      markPrice: market.markPrice,
      mode,
      notionalUsd: plan.notionalUsd,
      requestId,
      risk: riskPlan,
      secondConfirm: leverage > CONFIRM_LEVERAGE,
      shadowed,
      side,
      stopLoss,
      symbol: market.symbol,
      takeProfit,
      transaction,
      worstPrice: execution === 'market' ? plan.worstPrice : null,
    } satisfies PerpOpenQuote)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

perps.post('/perps/close/build', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  const body = (await c.req.json().catch(() => null)) as { symbol?: unknown; subaccountIndex?: unknown } | null
  const symbol = typeof body?.symbol === 'string' ? body.symbol : ''
  try {
    const market = await perpMarket(symbol)
    if (!market) return fail(c, 404, 'no_market', 'Phoenix does not list this market.')
    const a = accountView(await traderState(wallet), [market])
    const pos = a.positions.find(
      (p) =>
        p.symbol.toLowerCase() === symbol.toLowerCase() &&
        (typeof body?.subaccountIndex !== 'number' || p.subaccountIndex === body.subaccountIndex),
    )
    if (!pos) return fail(c, 404, 'no_position', 'There is no open position in this market.')
    if (pos.subaccountIndex === 0) {
      return fail(c, 409, 'cross_position', 'This position was opened outside Pulse. Close it on phoenix.trade.')
    }
    const transaction = await buildClose({
      baseLots: pos.baseLots,
      market,
      side: pos.side,
      subaccountIndex: pos.subaccountIndex,
      wallet,
    })
    const requestId = randomUUID()
    await beginCapture(requestId, {
      kind: 'close',
      market,
      side: pos.side === 'long' ? 'sell' : 'buy',
      size: pos.size,
      wallet,
    })
    remember(requestId, { title: `Closed ${pos.side} ${market.symbol}`, usd: pos.pnlUsd, wallet })
    return c.json({ requestId, transaction } satisfies PerpTxResponse)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

/** Cancel a resting limit order (and return its margin to the account). */
perps.post('/perps/cancel/build', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  const body = (await c.req.json().catch(() => null)) as { symbol?: unknown; subaccountIndex?: unknown } | null
  const symbol = typeof body?.symbol === 'string' ? body.symbol : ''
  const sub = typeof body?.subaccountIndex === 'number' ? body.subaccountIndex : 0
  if (sub <= 0) return fail(c, 400, 'bad_request', 'Only orders placed through Pulse (isolated) can be cancelled here.')
  try {
    const market = await perpMarket(symbol)
    if (!market) return fail(c, 404, 'no_market', 'Phoenix does not list this market.')
    const transaction = await buildCancel(wallet, market, sub)
    const requestId = remember(randomUUID(), { title: `Cancelled ${market.symbol} limit order`, usd: null, wallet })
    return c.json({ requestId, transaction } satisfies PerpTxResponse)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

/** Send a signed deposit, withdrawal, order, close or cancel, wait for the chain, then reconcile with Phoenix. */
perps.post('/perps/submit', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  const body = (await c.req.json().catch(() => null)) as { requestId?: unknown; signedTransaction?: unknown } | null
  if (typeof body?.signedTransaction !== 'string' || typeof body.requestId !== 'string') {
    return fail(c, 400, 'bad_request', 'Missing signed transaction.')
  }
  const entry = pending.get(body.requestId)
  if (!entry || entry.wallet !== wallet) return fail(c, 410, 'expired', 'This order expired. Please build it again.')
  try {
    const signature = await sendSigned(body.signedTransaction)
    const landed = await waitForConfirmation(signature)
    let reconciled: boolean | null = null
    if (landed === true) {
      pending.delete(body.requestId)
      commitCapture(body.requestId, signature)
      if (entry.freeDelta !== undefined && entry.freeBefore !== null && entry.freeBefore !== undefined) {
        const after = accountView(await traderState(wallet), []).freeUsd
        reconciled = after !== null && Math.abs(after - entry.freeBefore - entry.freeDelta) < 0.05
      }
      logPerp({ at: Date.now(), signature, title: entry.title, usd: entry.usd, wallet })
      notifyTransaction({
        caption: 'Confirmed on Solana · tap to view your Phoenix perps account.',
        mint: 'PERPS',
        screen: 'perps',
        signature,
        symbol: 'PERPS',
        title: entry.title,
        wallet,
      })
    }
    return c.json({
      message:
        landed === false
          ? 'Phoenix rejected it on chain. Your funds stayed where they were, apart from the network fee.'
          : landed === null
            ? 'Not confirmed yet. Check your wallet history before trying again.'
            : reconciled === false
              ? 'Confirmed on chain; Phoenix’s balance has not caught up yet. Refresh in a minute.'
              : null,
      reconciled,
      signature,
      status: landed === true ? 'success' : landed === false ? 'failed' : 'unknown',
    } satisfies PerpSubmitResult)
  } catch (error) {
    console.error('perp submit failed', error)
    return fail(c, 502, 'send_failed', 'Could not send it. Check your wallet history before trying again.')
  }
})

const toReport = (r: PerpShadowRecord): PerpShadowReport => {
  const s = scorePerpShadow(r)
  return {
    actual: s.actual,
    arrivalMid: r.arrival.mid,
    at: r.arrival.at,
    done: s.done,
    id: r.id,
    immediate: s.immediate,
    kind: r.kind,
    makerFirst: s.makerFirst,
    side: r.side,
    signature: r.signature,
    size: r.size,
    split: s.split,
    symbol: r.symbol,
    verified: s.verified,
  }
}

/** Your perps Shadow Trade reports, newest first, and advice once 20 verified trades are in. */
perps.get('/perps/shadow', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to see Shadow Trade.')
  const records = perpShadowsOf(wallet)
  const advice = advisePerps(records.map(scorePerpShadow))
  return c.json({
    makerFullPct: advice.makerFullPct,
    medianSavingUsd: advice.medianSavingUsd,
    method: advice.method,
    needed: advice.needed,
    rangeUsd: advice.rangeUsd,
    reason: advice.reason,
    reports: records.map(toReport).reverse().slice(0, 50),
    verified: advice.verified,
  } satisfies PerpShadowResponse)
})

/**
 * Every 30 minutes: for wallets that traded perps through Pulse in the last 30 days and turned alerts on, push once
 * a day per position when funding against it crosses the Protect line (the strictest mode's line, since the
 * server does not know which mode the phone is in).
 */
const fundingSent = new Map<string, string>()
export function startFundingAlerts() {
  setInterval(() => {
    void (async () => {
      const since = Date.now() - 30 * 86_400_000
      const wallets = new Set<string>()
      for (const w of [...new Set(perpLogsOfAll(since))]) if (pushTokenOf(w)) wallets.add(w)
      const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10)
      for (const wallet of wallets) {
        try {
          const acc = await accountFor(wallet, 'protect')
          for (const p of acc.positions) {
            if (!p.funding?.alert) continue
            const key = `${wallet}:${p.symbol}:${p.subaccountIndex}`
            if (fundingSent.get(key) === day) continue
            fundingSent.set(key, day)
            const title = `${p.symbol} funding is costing you`
            const caption = `About $${p.funding.dailyUsd.toFixed(2)} a day on your ${p.side} at the last rate.`
            addAlert({
              at: Date.now(),
              caption,
              mint: p.symbol,
              symbol: p.symbol,
              title,
              type: 'perp_funding',
              user: wallet,
            })
            const to = pushTokenOf(wallet)
            if (to) await sendPush({ body: caption, title, to })
          }
        } catch (error) {
          console.error('funding alert failed', String(error))
        }
      }
    })()
  }, 30 * 60_000).unref()
}

function perpLogsOfAll(since: number): string[] {
  return allPerpWallets().filter((w) => perpLogsOf(w).some((l) => l.at >= since))
}
