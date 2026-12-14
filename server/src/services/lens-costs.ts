import { buyCostRate, sellCostRate, type SpotCostRates } from '../rules/lens-costs'
import { getOrder, USDC_MINT } from './jupiter'
import { mintDecimals } from './solana-rpc'

const TTL_MS = 15_000
const cache = new Map<string, { at: number; value: Promise<SpotCostRates | null> }>()

/**
 * Entry and exit cost of a spot trade of about `notionalUsd`, read from two real Jupiter quotes (no wallet, nothing
 * signed): a buy of `notionalUsd` USDC and a sell of the same value in tokens, both compared with `marketPriceUsd`.
 * Returns null when either quote is unavailable, so the caller can say costs are unknown rather than invent a rate.
 */
export function quoteSpotCosts(
  mint: string,
  marketPriceUsd: number,
  notionalUsd: number,
): Promise<SpotCostRates | null> {
  if (!(notionalUsd >= 1) || !(marketPriceUsd > 0)) return Promise.resolve(null)
  // Sizes within the same $ bucket share a quote; the rate barely moves inside it.
  const key = `${mint}:${Math.round(notionalUsd)}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value
  const value = load(mint, marketPriceUsd, notionalUsd).catch(() => null)
  cache.set(key, { at: Date.now(), value })
  if (cache.size > 200) for (const [k, v] of cache) if (Date.now() - v.at >= TTL_MS) cache.delete(k)
  return value
}

async function load(mint: string, mid: number, notionalUsd: number): Promise<SpotCostRates | null> {
  const decimals = await mintDecimals(mint)
  const spendRaw = BigInt(Math.round(notionalUsd * 1_000_000))
  const sellTokens = notionalUsd / mid
  const sellRaw = BigInt(Math.floor(sellTokens * 10 ** decimals))
  if (spendRaw <= 0n || sellRaw <= 0n) return null

  const [buy, sell] = await Promise.all([
    getOrder({ amount: spendRaw.toString(), inputMint: USDC_MINT, outputMint: mint }),
    getOrder({ amount: sellRaw.toString(), inputMint: mint, outputMint: USDC_MINT }),
  ])
  if (!buy.outAmount || buy.outAmount === '0' || !sell.outAmount || sell.outAmount === '0') return null

  const entryRate = buyCostRate(notionalUsd, Number(buy.outAmount) / 10 ** decimals, mid)
  const exitRate = sellCostRate(Number(sellRaw) / 10 ** decimals, Number(sell.outAmount) / 1_000_000, mid)
  if (entryRate === null || exitRate === null) return null
  return { entryRate, exitRate }
}
