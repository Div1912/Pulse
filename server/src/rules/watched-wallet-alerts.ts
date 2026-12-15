import type { WatchedWalletPref } from '../api-types'

export interface WatchedTradeEvent {
  txKey: string
  wallet: string
  side: 'buy' | 'sell'
  mint: string
  symbol: string
  volumeUsd: number
}

/**
 * Pure M3 rule: decides whether a trade by a watched wallet should trigger an alert.
 * Enforces enabled flag, side filter (`buy`, `sell`, or `both`), `minUsd` threshold, and caller-provided dedupe check.
 */
export function evaluateWatchedWalletTrade(
  pref: WatchedWalletPref,
  trade: WatchedTradeEvent,
  alreadySeen: boolean,
): { fire: boolean; title?: string; caption?: string } {
  if (!pref.alertsEnabled || alreadySeen) return { fire: false }
  if (pref.address !== trade.wallet) return { fire: false }
  if (pref.sides !== 'both' && pref.sides !== trade.side) return { fire: false }
  if (!Number.isFinite(trade.volumeUsd) || trade.volumeUsd < Math.max(1, pref.minUsd)) return { fire: false }

  const verb = trade.side === 'buy' ? 'bought' : 'sold'
  const short = `${trade.wallet.slice(0, 4)}…${trade.wallet.slice(-4)}`
  const usd = trade.volumeUsd >= 1000 ? `$${(trade.volumeUsd / 1000).toFixed(1)}k` : `$${Math.round(trade.volumeUsd)}`
  return {
    caption: `${usd} ${trade.side} detected on Solana. Tap to inspect ${trade.symbol}.`,
    fire: true,
    title: `Watched wallet ${short} ${verb} ${trade.symbol}`,
  }
}
