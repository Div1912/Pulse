/** PRODUCT §7.2: Jupiter's price must be within 3% of CoinGecko's, else the swap is refused. */
export const PRICE_TOLERANCE_PCT = 3

export interface PriceCheck {
  ok: boolean
  /** Signed: positive = Jupiter is more expensive than CoinGecko. */
  diffPct: number
}

export function priceCheck(jupiterPrice: number, coingeckoPrice: number): PriceCheck | null {
  if (!Number.isFinite(jupiterPrice) || !Number.isFinite(coingeckoPrice) || jupiterPrice <= 0 || coingeckoPrice <= 0) {
    return null
  }
  const diffPct = ((jupiterPrice - coingeckoPrice) / coingeckoPrice) * 100
  return {
    diffPct, // Tiny epsilon so a price exactly 3% away is not tipped over by floating-point error.
    ok: Math.abs(diffPct) <= PRICE_TOLERANCE_PCT + 1e-9,
  }
}
