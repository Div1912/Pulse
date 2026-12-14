/**
 * Spot trading costs measured from real Jupiter quotes instead of an assumed fee rate.
 *
 * A quote's `outAmount` is what the taker receives, so it is already net of Jupiter's route fees, any platform fee
 * and price impact. Costs are therefore read as the gap between the quote and the market price and are never added to
 * a separate fee rate, which would count the same money twice.
 *
 * - Entry cost is KNOWN: the buy quote for the exact size that will be traded now.
 * - Exit cost is ESTIMATED: a sell quote for the same size at today's liquidity, because the real exit happens later
 *   (at the stop-loss or target) when depth and price will differ.
 */

const finitePositive = (n: number) => Number.isFinite(n) && n > 0

/** Extra cost of a buy versus the market price, as a share of the amount spent. Never negative. */
export function buyCostRate(spendUsd: number, tokensOut: number, marketPriceUsd: number): number | null {
  if (!finitePositive(spendUsd) || !finitePositive(tokensOut) || !finitePositive(marketPriceUsd)) return null
  const paidPerToken = spendUsd / tokensOut
  return Math.max(0, paidPerToken / marketPriceUsd - 1)
}

/** Shortfall of a sell versus the market price, as a share of the position's market value. Never negative. */
export function sellCostRate(tokensIn: number, usdOut: number, marketPriceUsd: number): number | null {
  if (!finitePositive(tokensIn) || !finitePositive(usdOut) || !finitePositive(marketPriceUsd)) return null
  return Math.max(0, 1 - usdOut / (tokensIn * marketPriceUsd))
}

export interface SpotCostRates {
  /** Known: from the buy quote for this size. */
  entryRate: number
  /** Estimated: from a sell quote for this size at current liquidity. */
  exitRate: number
}
