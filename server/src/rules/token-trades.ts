import type { TokenTradeRow } from '../api-types'
import type { TokenTradesResponse as CgTokenTradesResponse } from '../services/coingecko/rest'

function toNum(v: string | null | undefined): number | null {
  if (!v) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Maps CoinGecko REST token trades into clean UI rows, marking known smart wallets (R3). */
export function mapTokenTrades(
  raw: CgTokenTradesResponse['data'],
  smartWallets: ReadonlySet<string>,
  limit = 25,
): TokenTradeRow[] {
  return raw
    .map((item): TokenTradeRow | null => {
      const a = item.attributes
      if (!a.tx_hash || (a.kind !== 'buy' && a.kind !== 'sell')) return null
      const at = Date.parse(a.block_timestamp)
      if (!Number.isFinite(at)) return null
      const priceUsd = a.kind === 'buy' ? toNum(a.price_to_in_usd) : toNum(a.price_from_in_usd)
      return {
        at,
        priceUsd,
        side: a.kind,
        smart: smartWallets.has(a.tx_from_address),
        txHash: a.tx_hash,
        volumeUsd: toNum(a.volume_in_usd),
        wallet: a.tx_from_address,
      }
    })
    .filter((row): row is TokenTradeRow => row !== null)
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
}
