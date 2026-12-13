import type { SafetyInput, SafetyResult } from '../rules/safety'
import { evaluateSafety } from '../rules/safety'
import type { PoolAttributes, TokenInfoResponse } from './coingecko/rest'
import { liquidityChange1h, recordLiquidity } from './liquidity-history'

/** Known programs and stablecoins: authority checks are skipped (D-06). */
const MAJOR_MINTS = new Set([
  'So11111111111111111111111111111111111111112', // wSOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', // JUP
])

export const num = (value: string | number | null | undefined) => {
  if (value === null || value === undefined) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** Builds the safety input from one pool + token info and evaluates it. Shared by the feed and the token screen. */
export function assess(args: {
  mint: string
  pool: PoolAttributes
  poolFetchedAt: number
  info: { at: number; value: TokenInfoResponse } | null
}): { input: SafetyInput; result: SafetyResult } {
  const { info, mint, pool, poolFetchedAt } = args
  const liquidityUsd = num(pool.reserve_in_usd)
  if (liquidityUsd !== null) recordLiquidity(pool.address, liquidityUsd)
  const attrs = info?.value.data.attributes
  const now = Date.now()

  const input: SafetyInput = {
    createdAt: pool.pool_created_at,
    dataAgeMs: now - Math.min(poolFetchedAt, info?.at ?? 0),
    freezeAuthority: attrs?.freeze_authority ?? null,
    gtScore: attrs?.gt_score ?? null,
    isHoneypot: attrs?.is_honeypot ?? null,
    isMajor: MAJOR_MINTS.has(mint),
    liquidityChange1hPct: liquidityChange1h(pool.address),
    liquidityUsd,
    mintAuthority: attrs?.mint_authority ?? null,
    now,
    top10Pct: num(attrs?.holders?.distribution_percentage?.top_10),
  }
  return { input, result: evaluateSafety(input) }
}
