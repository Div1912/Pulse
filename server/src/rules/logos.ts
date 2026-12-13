export interface CoinRow {
  symbol: string
  image: string | null
  market_cap_rank: number | null
}

/** Perp tickers like "1000BONK" or "kPEPE" are scaled versions of the coin; the logo is the coin's. */
export const baseSymbol = (symbol: string) => symbol.replace(/^(1000000|1000|k)(?=[A-Z])/, '').toLowerCase()

/**
 * Logo per perp symbol from CoinGecko coin rows. Several coins can share a ticker, so the best market-cap rank wins;
 * a symbol with no match maps to null.
 */
export function pickLogos(symbols: string[], rows: CoinRow[]): Record<string, string | null> {
  const best = new Map<string, CoinRow>()
  for (const r of rows) {
    if (!r.image) continue
    const cur = best.get(r.symbol.toLowerCase())
    if (!cur || (r.market_cap_rank ?? Infinity) < (cur.market_cap_rank ?? Infinity)) best.set(r.symbol.toLowerCase(), r)
  }
  return Object.fromEntries(symbols.map((s) => [s, best.get(baseSymbol(s))?.image ?? null]))
}
