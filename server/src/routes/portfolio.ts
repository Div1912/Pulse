import { Hono } from 'hono'

import { fail, upstreamDown } from '../http'

import type { Holding, PortfolioResponse } from '../api-types'
import { buildPositions } from '../rules/positions'
import { tradesOf } from '../services/trade-store'
import { walletFromRequest } from './auth'
import { mergeHoldings, solHolding, tokenPnlByMint, walletPnlTotals, WRAPPED_SOL } from '../rules/holdings'
import { solPriceUsd, walletBalances, walletPnl } from '../services/coingecko/rest'
import { solBalanceLamports } from '../services/solana-rpc'
import { num } from '../services/token-safety'

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const SETTLE_MS = 3 * 60_000

export const portfolio = new Hono()

portfolio.get('/portfolio/:address', async (c) => {
  const address = c.req.param('address')
  if (!ADDRESS.test(address)) return fail(c, 400, 'bad_address', 'That is not a valid wallet address.')

  // Pulse trade history is shown only to the wallet's own signed-in session; lookups of other wallets get holdings only.
  const isOwner = (await walletFromRequest(c.req.header('authorization'))) === address

  try {
    // Tokens come from CoinGecko (priced pools only); SOL is read from the chain, so it shows even when CoinGecko's
    // wallet list is empty, missing SOL, or not available on the plan.
    const [balances, lamports, solPrice, pnlRes] = await Promise.allSettled([
      walletBalances(address),
      solBalanceLamports(address),
      solPriceUsd(),
      walletPnl(address),
    ])
    if (pnlRes.status === 'rejected') console.error('wallet pnl failed', String(pnlRes.reason))
    const pnlAttrs = pnlRes.status === 'fulfilled' ? pnlRes.value.value.data.attributes : null
    const tokenPnl = pnlAttrs ? tokenPnlByMint(pnlAttrs.token_stats ?? []) : new Map<string, number>()
    if (balances.status === 'rejected' && lamports.status === 'rejected') throw balances.reason
    if (balances.status === 'rejected') console.error('wallet balances failed', balances.reason)
    if (lamports.status === 'rejected') console.error('SOL balance (RPC) failed', lamports.reason)
    if (solPrice.status === 'rejected') console.error('SOL price (CoinGecko) failed', solPrice.reason)
    console.log(
      `portfolio ${address.slice(0, 4)}...${address.slice(-4)}: coingecko=${balances.status}` +
        `${balances.status === 'fulfilled' ? `(${balances.value.value.data.attributes.balances.length} tokens)` : ''}` +
        ` rpc=${lamports.status}${lamports.status === 'fulfilled' ? `(${lamports.value} lamports)` : ''}` +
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
    const sol =
      lamports.status === 'fulfilled' && solPrice.status === 'fulfilled' && solPrice.value.value.solana?.usd
        ? solHolding(
            lamports.value,
            solPrice.value.value.solana.usd,
            solPrice.value.value.solana.usd_24h_change ?? null,
          )
        : null
    const holdings = mergeHoldings(fromCoinGecko, sol)
    const note =
      balances.status === 'rejected'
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
