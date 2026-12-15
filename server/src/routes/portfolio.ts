import { Hono } from 'hono'

import { fail, upstreamDown } from '../http'

import type { Holding, PortfolioHistoryResponse, PortfolioResponse } from '../api-types'
import { buildPositions } from '../rules/positions'
import { getPortfolioHistory, recordPortfolioSnapshot } from '../services/portfolio-history-store'
import { tradesOf } from '../services/trade-store'
import { walletFromRequest } from './auth'
import {
  mergeHoldings,
  reconcileChainHoldings,
  solHolding,
  tokenPnlByMint,
  USDC_MINT,
  walletPnlTotals,
  WRAPPED_SOL,
  type TokenDisplayMeta,
} from '../rules/holdings'
import { multiTokens, solPriceUsd, walletBalances, walletPnl } from '../services/coingecko/rest'
import { solBalanceLamports, walletTokenAccounts } from '../services/solana-rpc'
import { num } from '../services/token-safety'

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const SETTLE_MS = 3 * 60_000
const RECENT_BUY_MS = 24 * 60 * 60_000

export const portfolio = new Hono()

portfolio.get('/portfolio/:address', async (c) => {
  const address = c.req.param('address')
  if (!ADDRESS.test(address)) return fail(c, 400, 'bad_address', 'That is not a valid wallet address.')

  // Pulse trade history is shown only to the wallet's own signed-in session; lookups of other wallets get holdings only.
  const isOwner = (await walletFromRequest(c.req.header('authorization'))) === address

  try {
    // Read live SOL + SPL/Token-2022 balances directly from Solana RPC alongside CoinGecko pricing/PnL so newly
    // swapped tokens show up in Pulse Portfolio immediately instead of waiting on CoinGecko's wallet indexer.
    const [balances, lamports, chainTokensRes, solPrice, pnlRes] = await Promise.allSettled([
      walletBalances(address),
      solBalanceLamports(address),
      walletTokenAccounts(address),
      solPriceUsd(),
      walletPnl(address),
    ])
    if (pnlRes.status === 'rejected') console.error('wallet pnl failed', String(pnlRes.reason))
    const pnlAttrs = pnlRes.status === 'fulfilled' ? pnlRes.value.value.data.attributes : null
    const tokenPnl = pnlAttrs ? tokenPnlByMint(pnlAttrs.token_stats ?? []) : new Map<string, number>()
    if (balances.status === 'rejected' && lamports.status === 'rejected' && chainTokensRes.status === 'rejected') {
      throw balances.reason
    }
    if (balances.status === 'rejected') console.error('wallet balances failed', balances.reason)
    if (lamports.status === 'rejected') console.error('SOL balance (RPC) failed', lamports.reason)
    if (chainTokensRes.status === 'rejected') console.error('SPL balances (RPC) failed', chainTokensRes.reason)
    if (solPrice.status === 'rejected') console.error('SOL price (CoinGecko) failed', solPrice.reason)
    console.log(
      `portfolio ${address.slice(0, 4)}...${address.slice(-4)}: coingecko=${balances.status}` +
        `${balances.status === 'fulfilled' ? `(${balances.value.value.data.attributes.balances.length} tokens)` : ''}` +
        ` rpc=${lamports.status}${lamports.status === 'fulfilled' ? `(${lamports.value} lamports)` : ''}` +
        ` spl=${chainTokensRes.status}${chainTokensRes.status === 'fulfilled' ? `(${chainTokensRes.value.length} mints)` : ''}` +
        ` solPrice=${solPrice.status}${solPrice.status === 'fulfilled' ? `(${solPrice.value.value.solana?.usd ?? 'none'})` : ''}`,
    )

    const fromCoinGecko: Holding[] =
      balances.status === 'fulfilled'
        ? balances.value.value.data.attributes.balances.flatMap((b) => {
            const valueUsd = num(b.value_usd)
            if (valueUsd === null || b.balance === null) return []
            return [
              {
                balance: b.balance,
                change24hPct: num(b.h24_price_change_percentage),
                mint: b.token_type === 'native' ? WRAPPED_SOL : b.address,
                name: b.name,
                pnlUsd: tokenPnl.get(b.token_type === 'native' ? WRAPPED_SOL : b.address) ?? null,
                priceUsd: num(b.price_usd),
                symbol: b.symbol,
                valueUsd,
              },
            ]
          })
        : []

    const trades = tradesOf(address)
    const now = Date.now()
    const recentBoughtMints = new Set(
      trades.filter((t) => t.side === 'buy' && now - t.at < RECENT_BUY_MS).map((t) => t.mint),
    )

    const solUsd = solPrice.status === 'fulfilled' ? (solPrice.value.value.solana?.usd ?? null) : null
    const metaByMint = new Map<string, TokenDisplayMeta>([
      [USDC_MINT, { name: 'USD Coin', priceUsd: 1, symbol: 'USDC' }],
      [WRAPPED_SOL, { name: 'Wrapped SOL', priceUsd: solUsd, symbol: 'WSOL' }],
    ])
    for (const t of trades) {
      if (!metaByMint.has(t.mint)) {
        metaByMint.set(t.mint, { name: t.symbol, priceUsd: null, symbol: t.symbol })
      }
    }

    const chainTokens = chainTokensRes.status === 'fulfilled' ? chainTokensRes.value : null
    if (chainTokens && chainTokens.length > 0) {
      const cgMints = new Set(fromCoinGecko.map((h) => h.mint))
      const missingMints = chainTokens
        .map((t) => t.mint)
        .filter((mint) => !cgMints.has(mint) && mint !== USDC_MINT && mint !== WRAPPED_SOL)
      if (missingMints.length > 0) {
        const fetched = await multiTokens(missingMints)
        for (const [mint, meta] of fetched) metaByMint.set(mint, meta)
      }
    }

    const reconciledSpl = reconcileChainHoldings({
      chainTokens,
      fromCoinGecko,
      metaByMint,
      recentBoughtMints,
      tokenPnl,
    })

    const sol =
      lamports.status === 'fulfilled' && solPrice.status === 'fulfilled' && solPrice.value.value.solana?.usd
        ? solHolding(
            lamports.value,
            solPrice.value.value.solana.usd,
            solPrice.value.value.solana.usd_24h_change ?? null,
          )
        : null
    const holdings = mergeHoldings(reconciledSpl, sol, lamports.status === 'fulfilled')
    const note =
      balances.status === 'rejected' && chainTokensRes.status === 'rejected'
        ? 'The token list is not available right now, so only SOL is shown.'
        : lamports.status === 'rejected' || solPrice.status === 'rejected'
          ? 'SOL could not be read right now, so it may be missing.'
          : null

    const totalValueUsd = holdings.reduce((sum, h) => sum + h.valueUsd, 0)
    // Value a day ago for each holding = value / (1 + change). Holdings without a change figure are left out of the delta.
    let changeUsd = 0
    let base = 0
    for (const h of holdings) {
      if (h.change24hPct === null || h.change24hPct <= -100) continue
      const before = h.valueUsd / (1 + h.change24hPct / 100)
      changeUsd += h.valueUsd - before
      base += before
    }

    // A trade from the last few minutes may not show in CoinGecko's balances yet; leave that token out for now
    // rather than showing a false −100 %.
    const values = new Map(holdings.map((h) => [h.mint, h.valueUsd]))
    const settling = new Set(
      tradesOf(address)
        .filter((t) => Date.now() - t.at < SETTLE_MS && !values.has(t.mint))
        .map((t) => t.mint),
    )
    const positions = !isOwner
      ? []
      : buildPositions(
          tradesOf(address).filter((t) => !settling.has(t.mint)),
          values,
        )

    recordPortfolioSnapshot(address, totalValueUsd)

    return c.json({
      address,
      allTimePnlUsd: positions.length > 0 ? positions.reduce((sum, p) => sum + p.pnlUsd, 0) : null,
      positions,
      change24hPct: base > 0 ? (changeUsd / base) * 100 : null,
      change24hUsd: base > 0 ? changeUsd : null,
      holdings,
      note,
      pnl: pnlAttrs ? walletPnlTotals(pnlAttrs) : null,
      totalValueUsd,
      updatedAt: new Date().toISOString(),
    } satisfies PortfolioResponse)
  } catch (error) {
    console.error('portfolio failed', error)
    return upstreamDown(c)
  }
})

/** H1: Daily portfolio net-worth history (up to 90 days). */
portfolio.get('/portfolio/:address/history', (c) => {
  const address = c.req.param('address')
  if (!ADDRESS.test(address)) return fail(c, 400, 'bad_address', 'That is not a valid wallet address.')
  return c.json({
    address,
    points: getPortfolioHistory(address),
  } satisfies PortfolioHistoryResponse)
})
