import type { TokenTradesResponse } from '../services/coingecko/rest'

/** Wrapped SOL mint: a buy paid in SOL shows its size in SOL, as traders count it. */
export const WSOL = 'So11111111111111111111111111111111111111112'
/** A single buy at least this big in the last hour is a whale buy. */
export const WHALE_USD = 5_000
/** Hourly volume at least this many times the 24 h hourly average reads as "Volume up". */
export const VOLUME_UP_RATIO = 2

export interface ContextInput {
  label: 'safe' | 'risky' | 'danger' | 'unknown'
  reason: string | null
  mint: string
  smartHolders: number
  trades: TokenTradesResponse['data'] | null
  volumeH1: number | null
  volumeH24: number | null
  buysH1: number | null
  sellsH1: number | null
  now: number
}

const usd = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : `$${Math.round(n)}`)
const num = (v: string | null | undefined) => {
  const n = v == null ? NaN : Number(v)
  return Number.isFinite(n) ? n : null
}

/** The biggest buy of this token in the last hour, if it is a whale buy: "Whale bought 40 SOL" or "Whale bought $12k". */
export function whaleText(trades: TokenTradesResponse['data'], mint: string, now: number): string | null {
  let best: { usd: number; sol: number | null } | null = null
  for (const { attributes: t } of trades) {
    if (t.to_token_address !== mint) continue
    const at = Date.parse(t.block_timestamp)
    if (!Number.isFinite(at) || now - at > 3_600_000) continue
    const value = num(t.volume_in_usd)
    if (value === null || value < WHALE_USD || (best && best.usd >= value)) continue
    const solPrice = num(t.price_from_in_usd)
    best = { sol: t.from_token_address === WSOL && solPrice ? value / solPrice : null, usd: value }
  }
  if (!best) return null
  return best.sol !== null ? `Whale bought ${Math.round(best.sol)} SOL` : `Whale bought ${usd(best.usd)}`
}

/** "Volume up 4x" when the last hour traded at least twice the 24 h hourly average. */
export function volumeUpText(volumeH1: number | null, volumeH24: number | null): string | null {
  if (!volumeH1 || !volumeH24) return null
  const ratio = volumeH1 / (volumeH24 / 24)
  return ratio >= VOLUME_UP_RATIO ? `Volume up ${Math.floor(ratio)}x` : null
}

/**
 * The one line under a feed card (plan §05 feed mock-up). Risky, Danger and Unknown show why. Otherwise the strongest
 * real signal: smart wallets in, a whale buy, a volume jump, then the hour's buys and sells.
 */
export function feedContext(input: ContextInput): string {
  if (input.label !== 'safe') return input.reason ?? 'No CoinGecko data yet'
  if (input.smartHolders > 0) {
    return `${input.smartHolders} smart ${input.smartHolders === 1 ? 'wallet' : 'wallets'} in`
  }
  const whale = input.trades ? whaleText(input.trades, input.mint, input.now) : null
  if (whale) return whale
  const volume = volumeUpText(input.volumeH1, input.volumeH24)
  if (volume) return volume
  if (input.buysH1 !== null && input.sellsH1 !== null) return `${input.buysH1} buys · ${input.sellsH1} sells in 1 h`
  return 'Checked just now'
}
