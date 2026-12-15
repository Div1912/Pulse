import type { SafetyLabel } from '../api-types'
import type { VerifiedAssetProfile } from './verified-assets'

/** PRODUCT.md §7.1. Pure function: evaluate in order, first match wins. */
export interface SafetyInput {
  /** Pool liquidity (reserve_in_usd). */
  liquidityUsd: number | null
  /** % change in liquidity over the last hour (negative = down). Null when there is no 1 h history yet (D-05). */
  liquidityChange1hPct: number | null
  /** Share held by the top 10 wallets, in percent. */
  top10Pct: number | null
  /** CoinGecko strings: "no" = renounced; anything else non-empty = still active. */
  mintAuthority: string | null
  freezeAuthority: string | null
  /** Boolean or CoinGecko string ("unknown"). Only an explicit yes is a flag (D-33). */
  isHoneypot: boolean | string | null
  gtScore: number | null
  /** ISO time the pool was created. */
  createdAt: string | null
  /** Known programs / stablecoins skip the authority checks (D-06). */
  isMajor: boolean
  /** Protocol-aware profile for canonical wrapped, staked, stablecoin, and verified Solana assets. */
  verifiedAsset?: VerifiedAssetProfile | null
  /** Age of the oldest data used, in ms. */
  dataAgeMs: number
  now: number
}

export interface SafetyResult {
  label: SafetyLabel
  /** First matching condition in plain words. */
  reason: string | null
  score: number | null
}

export const STALE_AFTER_MS = 5 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const usd = (n: number) => (n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${Math.round(n)}`)
const pct = (n: number) => `${Math.round(n)}%`

function authorityActive(value: string | null): boolean | null {
  if (value === null || value === '' || value === 'unknown') return null
  return value !== 'no'
}

export function evaluateSafety(i: SafetyInput): SafetyResult {
  const score = i.gtScore === null ? null : Math.round(i.gtScore)
  const verified = i.verifiedAsset ?? null
  const skipAuthority = i.isMajor || Boolean(verified?.protocolMintControlled)
  const skipConcentration = Boolean(verified?.custodialConcentrationExpected)

  const mint = skipAuthority ? false : authorityActive(i.mintAuthority)
  const freeze = skipAuthority ? false : authorityActive(i.freezeAuthority)
  const ageMs = i.createdAt ? i.now - Date.parse(i.createdAt) : null

  // Danger (honeypot & severe liquidity collapse ALWAYS apply, even to canonical assets)
  if (i.isHoneypot === true || i.isHoneypot === 'yes')
    return { label: 'danger', reason: 'Flagged as a honeypot', score }
  if (i.liquidityUsd !== null && i.liquidityUsd < 10_000)
    return { label: 'danger', reason: `Liquidity only ${usd(i.liquidityUsd)}`, score }
  if (i.liquidityChange1hPct !== null && i.liquidityChange1hPct < -30)
    return { label: 'danger', reason: `Liquidity down ${pct(-i.liquidityChange1hPct)} in 1 h`, score }
  if (!skipConcentration && i.top10Pct !== null && i.top10Pct > 75)
    return { label: 'danger', reason: `Top 10 hold ${pct(i.top10Pct)}`, score }
  if (mint === true) return { label: 'danger', reason: 'Mint authority still active', score }

  // Risky
  if (i.liquidityUsd !== null && i.liquidityUsd < 100_000)
    return { label: 'risky', reason: `Low liquidity (${usd(i.liquidityUsd)})`, score }
  if (!skipConcentration && i.top10Pct !== null && i.top10Pct >= 50)
    return { label: 'risky', reason: `Top 10 hold ${pct(i.top10Pct)}`, score }
  if (freeze === true) return { label: 'risky', reason: 'Freeze authority present', score }
  if (i.gtScore !== null && i.gtScore < 40) return { label: 'risky', reason: `Low CoinGecko score (${score})`, score }
  if (ageMs !== null && ageMs < DAY_MS) return { label: 'risky', reason: 'Token is less than 24 h old', score }

  // Safe only with every required input present and fresh.
  const missing =
    i.liquidityUsd === null ||
    (!skipConcentration && i.top10Pct === null) ||
    i.gtScore === null ||
    i.createdAt === null ||
    mint === null ||
    freeze === null
  if (missing) return { label: 'unknown', reason: 'Not enough data to check', score }
  if (i.dataAgeMs > STALE_AFTER_MS) return { label: 'unknown', reason: 'Data is out of date', score }

  return { label: 'safe', reason: null, score }
}
