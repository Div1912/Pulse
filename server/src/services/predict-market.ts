import type { PredictTf } from '../api-types'
import { assess, num } from './token-safety'
import { mergeCandles, ohlcvStream } from './coingecko/ohlcv-stream'
import { poolOhlcv, poolOhlcvLive, tokenInfo, tokenPools } from './coingecko/rest'

/** PRODUCT §7.5 / D-09: liquidity ≥ $100k, 24 h volume ≥ $50k, safety label not Danger. */
const MIN_LIQUIDITY = 100_000
const MIN_VOLUME_24H = 50_000

export interface PredictMarket {
  eligible: boolean
  reason: string | null
  symbol: string
  pool: string
  buyersPct: number | null
}

export async function predictMarket(mint: string): Promise<PredictMarket | null> {
  const pools = await tokenPools(mint)
  const best = [...pools.value.data].sort(
    (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
  )[0]
  if (!best) return null

  const attrs = best.attributes
  const symbol = pools.value.included?.find((t) => t.attributes.address === mint)?.attributes.symbol ?? 'TOKEN'
  const liquidity = num(attrs.reserve_in_usd) ?? 0
  const volume = num(attrs.volume_usd?.h24) ?? 0
  const info = await tokenInfo(mint).catch(() => null)
  const { result } = assess({ info, mint, pool: attrs, poolFetchedAt: pools.at })

  const m5 = attrs.transactions.m5
  const traders = m5 ? m5.buyers + m5.sellers : 0
  const buyersPct = m5 && traders >= 5 ? Math.round((m5.buyers / traders) * 100) : null

  let reason: string | null = null
  if (liquidity < MIN_LIQUIDITY) reason = 'Not enough liquidity for fair calls.'
  else if (volume < MIN_VOLUME_24H) reason = 'Not enough trading volume for fair calls.'
  else if (result.label === 'danger') reason = 'Pulse does not offer calls on tokens marked Danger.'

  return { buyersPct, eligible: reason === null, pool: attrs.address, reason, symbol }
}

export interface CandleResult {
  open: number
  close: number
}

/**
 * The closed candle that starts at `candleOpen` (ms). 1 and 5 min use the native candle; 10 min is two 5-min candles
 * (open of the first, close of the second). Null when CoinGecko has no candle for it (no trades, or not ready yet).
 */
export async function closedCandle(pool: string, tf: PredictTf, candleOpen: number): Promise<CandleResult | null> {
  const aggregate = tf === 1 ? 1 : 5
  const list = (await poolOhlcv(pool, 'minute', aggregate, 30)).value.data.attributes.ohlcv_list
  const at = (ms: number) => list.find((c) => c[0] * 1000 === ms)
  const first = at(candleOpen)
  if (!first) return null
  if (tf !== 10) return { close: first[4], open: first[1] }
  const second = at(candleOpen + 5 * 60_000)
  return second ? { close: second[4], open: first[1] } : null
}

/** The token's most liquid pool, the one calls are made and settled on. */
export async function bestPool(mint: string): Promise<string | null> {
  const pools = await tokenPools(mint)
  const best = [...pools.value.data].sort(
    (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
  )[0]
  return best?.attributes.address ?? null
}

/**
 * Recent candles of the chosen length for the live chart, including the one still forming. With the CoinGecko
 * WebSocket on, the streamed candles are laid over 30 s-cached REST history; until the stream has the current candle,
 * the 5 s REST read is used.
 */
export async function liveCandles(pool: string, tf: PredictTf) {
  const aggregate = tf === 1 ? 1 : 5
  const limit = tf === 10 ? 80 : 40
  const streamed = ohlcvStream()?.watch(pool, aggregate === 1 ? '1m' : '5m') ?? []
  const last = streamed.at(-1)
  const intervalS = aggregate * 60
  if (last && last[0] >= Math.floor(Date.now() / 1000 / intervalS) * intervalS - intervalS) {
    const history = await poolOhlcv(pool, 'minute', aggregate, limit)
    return { at: Date.now(), candles: mergeCandles(history.value.data.attributes.ohlcv_list, streamed), live: true }
  }
  const res = await poolOhlcvLive(pool, aggregate, limit)
  return { at: res.at, candles: res.value.data.attributes.ohlcv_list, live: false }
}
