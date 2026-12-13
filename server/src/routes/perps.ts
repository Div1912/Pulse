import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'

import type {
  PerpAccountResponse,
  PerpMarketsResponse,
  PerpMarketView,
  PerpOpenQuote,
  PerpSubmitResult,
  PerpTxResponse,
} from '../api-types'
import { fail, upstreamDown } from '../http'
import { lossLimitReached } from '../rules/loss-limit'
import {
  CONFIRM_LEVERAGE,
  MAX_MARGIN_USD,
  MIN_MARGIN_USD,
  MODES,
  planOrder,
  stopBeforeLiquidation,
  type PerpMode,
  type PerpSide,
} from '../rules/perps'
import { waitForConfirmation } from '../services/jupiter-build'
import { USDC_MINT } from '../services/jupiter'
import { logPerp } from '../services/perp-store'
import {
  accountView,
  buildClose,
  buildDeposit,
  buildOpen,
  buildRegister,
  buildWithdraw,
  perpMarket,
  perpMarkets,
  PhoenixInputError,
  sendRegister,
  traderState,
  type PerpMarket,
} from '../services/phoenix'
import { tokenBalanceRaw } from '../services/solana-rpc'
import { tradesOf } from '../services/trade-store'
import { sendSigned } from '../services/transfer-build'
import { findUser } from '../services/user-store'
import { walletFromRequest } from './auth'

export const perps = new Hono()

const LIFETIME_MS = 60_000
/** Built transactions waiting for the wallet; the title is logged to History once the chain confirms. */
const pending = new Map<string, { at: number; title: string; usd: number | null; wallet: string }>()

function remember(wallet: string, title: string, usd: number | null): string {
  const now = Date.now()
  for (const [id, e] of pending) if (now - e.at > 10 * 60_000) pending.delete(id)
  const id = randomUUID()
  pending.set(id, { at: now, title, usd, wallet })
  return id
}

const view = (m: PerpMarket): PerpMarketView => ({
  change24hPct: m.change24hPct,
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
  const text = error instanceof Error ? error.message : ''
  if (/region|restricted|not available/i.test(text)) {
    return fail(c, 403, 'region', 'Phoenix is not available in your region.')
  }
  return upstreamDown(c)
}

perps.get('/perps/markets', async (c) => {
  try {
    const markets = await perpMarkets()
    return c.json({
      confirmLeverage: CONFIRM_LEVERAGE,
      markets: markets.map(view),
      maxMarginUsd: MAX_MARGIN_USD,
      minMarginUsd: MIN_MARGIN_USD,
      modes: MODES,
      updatedAt: new Date().toISOString(),
    } satisfies PerpMarketsResponse)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

perps.get('/perps/account', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  try {
    const [state, markets, usdcRaw] = await Promise.all([
      traderState(wallet),
      perpMarkets(),
      tokenBalanceRaw(wallet, USDC_MINT).catch(() => null),
    ])
    const a = accountView(state, markets)
    return c.json({
      freeUsd: a.freeUsd,
      positions: a.positions.map(({ baseLots: _lots, ...p }) => p),
      registered: a.registered,
      walletUsdc: usdcRaw === null ? null : Number(usdcRaw) / 1e6,
    } satisfies PerpAccountResponse)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

/** First time only: the wallet signs as fee payer, then Phoenix co-signs as onboarder and sends it. */
perps.post('/perps/register/build', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to trade perps.')
  try {
    return c.json({
      requestId: remember(wallet, 'Opened a Phoenix perps account', null),
      transaction: await buildRegister(wallet),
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
    if (landed) logPerp({ at: Date.now(), signature, title: 'Opened a Phoenix perps account', usd: null, wallet })
    return c.json({
      message:
        landed === false ? 'Phoenix could not open the account. Nothing was charged except the network fee.' : null,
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
    return c.json({
      requestId: remember(wallet, `Added ${usd.toFixed(2)} USDC to Phoenix`, usd),
      transaction: await buildDeposit(wallet, usd),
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
    return c.json({
      requestId: remember(wallet, `Withdrew ${usd.toFixed(2)} USDC from Phoenix`, usd),
      transaction: await buildWithdraw(wallet, usd),
    } satisfies PerpTxResponse)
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
  const marginUsd = typeof body?.marginUsd === 'number' ? Math.floor(body.marginUsd * 100) / 100 : Number.NaN
  const leverage = typeof body?.leverage === 'number' ? Math.floor(body.leverage * 10) / 10 : Number.NaN
  const takeProfit = priceOrNull(body?.takeProfit)
  const stopLoss = priceOrNull(body?.stopLoss)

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
    const plan = planOrder({
      leverage,
      marginUsd,
      mark: market.markPrice,
      mode,
      side,
      stopLoss,
      takeProfit,
      takerFee: market.takerFee,
      venueMaxLeverage: market.maxLeverage,
    })
    if (!plan.ok) return fail(c, 422, plan.code, plan.message)

    const a = accountView(await traderState(wallet), [market])
    if (!a.registered) return fail(c, 409, 'not_registered', 'Open your Phoenix account first.')
    if (a.freeUsd !== null && a.freeUsd < marginUsd + plan.feeUsd) {
      return fail(
        c,
        409,
        'low_free',
        `Add USDC to Phoenix first: ${a.freeUsd.toFixed(2)} is free, this needs about ${(marginUsd + plan.feeUsd).toFixed(2)}.`,
      )
    }

    const built = await buildOpen({
      marginUsd,
      market,
      quantity: plan.quantity,
      side,
      stopLoss,
      takeProfit,
      wallet,
      worstPrice: plan.worstPrice,
    })
    if (
      stopLoss !== null &&
      built.liquidationPrice !== null &&
      !stopBeforeLiquidation(side, stopLoss, built.liquidationPrice)
    ) {
      return fail(
        c,
        422,
        'stop_past_liquidation',
        `Your stop-loss is past the liquidation price ($${fmt(built.liquidationPrice)}). Move it closer or use less leverage.`,
      )
    }
    const title = `${side === 'long' ? 'Long' : 'Short'} ${market.symbol} ${leverage}x with $${marginUsd.toFixed(2)}`
    return c.json({
      expiresAt: Date.now() + LIFETIME_MS,
      feeUsd: plan.feeUsd,
      fundingIntervalHours: market.fundingIntervalHours,
      fundingPerInterval: market.fundingPerInterval,
      leverage,
      liquidationPrice: built.liquidationPrice,
      marginUsd,
      markPrice: market.markPrice,
      mode,
      notionalUsd: plan.notionalUsd,
      requestId: remember(wallet, title, marginUsd),
      secondConfirm: leverage > CONFIRM_LEVERAGE,
      side,
      stopLoss,
      symbol: market.symbol,
      takeProfit,
      transaction: built.transaction,
      worstPrice: side === 'long' ? plan.worstPrice : null,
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
    return c.json({
      requestId: remember(wallet, `Closed ${pos.side} ${market.symbol}`, pos.pnlUsd),
      transaction,
    } satisfies PerpTxResponse)
  } catch (error) {
    return phoenixDown(c, error)
  }
})

/** Send a signed deposit, withdrawal, open or close and wait for the chain. */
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
    if (landed === true) {
      pending.delete(body.requestId)
      logPerp({ at: Date.now(), signature, title: entry.title, usd: entry.usd, wallet })
    }
    return c.json({
      message:
        landed === false
          ? 'Phoenix rejected it on chain. Your funds stayed where they were, apart from the network fee.'
          : landed === null
            ? 'Not confirmed yet. Check your wallet history before trying again.'
            : null,
      signature,
      status: landed === true ? 'success' : landed === false ? 'failed' : 'unknown',
    } satisfies PerpSubmitResult)
  } catch (error) {
    console.error('perp submit failed', error)
    return fail(c, 502, 'send_failed', 'Could not send it. Check your wallet history before trying again.')
  }
})
