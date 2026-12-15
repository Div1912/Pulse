/** PRODUCT §7.2: Jupiter's price must be within 3% of CoinGecko's, else the swap is refused. */
export const PRICE_TOLERANCE_PCT = 3

/** Maximum Jupiter gasless fee (covering Solana gas + new ATA rent on $1–$5 swaps) excluded from price-check. */
const MAX_GASLESS_FEE_BPS = 1500

export interface PriceCheck {
  ok: boolean
  /** Signed: positive = Jupiter is more expensive than CoinGecko. */
  diffPct: number
}

export interface GaslessFeeInfo {
  feeBps?: number
  gasless?: boolean
}

function gaslessFeeFraction(info?: GaslessFeeInfo): number {
  if (!info?.gasless || typeof info.feeBps !== 'number' || !(info.feeBps > 0)) return 0
  if (info.feeBps > MAX_GASLESS_FEE_BPS) return 0
  return info.feeBps / 10_000
}

/**
 * Effective execution price paid per received token.
 * When Jupiter runs in gasless mode (covering SOL gas + new ATA rent out of USDC on small swaps),
 * strips the disclosed gasless fee before checking pool execution price against CoinGecko.
 */
export function effectiveBuyPrice(spentUsd: number, received: number, info?: GaslessFeeInfo): number {
  if (!(received > 0) || !(spentUsd > 0)) return Number.NaN
  const fee = gaslessFeeFraction(info)
  return (spentUsd * (1 - fee)) / received
}

/** Effective execution price received per sold token (reverses disclosed gasless fee on small sells). */
export function effectiveSellPrice(receivedUsd: number, soldTokens: number, info?: GaslessFeeInfo): number {
  if (!(soldTokens > 0) || !(receivedUsd > 0)) return Number.NaN
  const fee = gaslessFeeFraction(info)
  return receivedUsd / (1 - fee) / soldTokens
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
