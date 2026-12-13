/**
 * Whale trades on a held token's pool (plan §06 OnchainTrade: "dumps, whale buys"). One trade is a whale trade when it
 * is at least $10k and at least 2 % of the pool's liquidity, so busy large pools do not alert on routine size.
 */
export const WHALE_MIN_USD = 10_000
export const WHALE_MIN_POOL_SHARE = 0.02

const usd = (n: number) =>
  n >= 1_000_000
    ? `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
    : n >= 1000
      ? `$${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
      : `$${Math.round(n)}`

export function isWhale(volumeUsd: number, liquidityUsd: number | null): boolean {
  if (volumeUsd < WHALE_MIN_USD) return false
  return liquidityUsd === null || liquidityUsd <= 0 || volumeUsd / liquidityUsd >= WHALE_MIN_POOL_SHARE
}

export function whaleAlert(args: {
  kind: 'buy' | 'sell'
  volumeUsd: number
  liquidityUsd: number | null
  symbol: string
  heldUsd: number
}): { title: string; caption: string; type: 'whale_sell' | 'whale_buy' } {
  const share =
    args.liquidityUsd && args.liquidityUsd > 0
      ? ` · ${Math.max(1, Math.round((args.volumeUsd / args.liquidityUsd) * 100))}% of the pool`
      : ''
  const hold = `you hold ${usd(args.heldUsd)}`
  return args.kind === 'sell'
    ? {
        caption: `One sell${share} · ${hold}`,
        title: `$${args.symbol} whale sold ${usd(args.volumeUsd)}`,
        type: 'whale_sell',
      }
    : {
        caption: `One buy${share} · ${hold}`,
        title: `$${args.symbol} whale bought ${usd(args.volumeUsd)}`,
        type: 'whale_buy',
      }
}
