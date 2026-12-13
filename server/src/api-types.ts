/** Response shapes shared with the app (copied into src/shared/api/types.ts; keep in sync). */
export type SafetyLabel = 'safe' | 'risky' | 'danger' | 'unknown'

export type FeedTab = 'trending' | 'new' | 'smart'

export interface FeedCard {
  mint: string
  symbol: string
  name: string
  imageUrl: string | null
  /** USD price as CoinGecko returns it (string, so tiny prices keep their digits). */
  priceUsd: string | null
  /** Percent change over the last hour, e.g. 38.2 */
  change1hPct: number | null
  label: SafetyLabel
  /** Plain-words reason for Risky/Danger/Unknown, else null. */
  reason: string | null
  /** CoinGecko gt_score, shown next to Safe. */
  score: number | null
  /** One-line context under the price. */
  context: string
  liquidityUsd: number | null
  poolAddress: string
}

export interface FeedResponse {
  tab: FeedTab
  cards: FeedCard[]
  /** ISO time the data was fetched from CoinGecko. */
  updatedAt: string
}
