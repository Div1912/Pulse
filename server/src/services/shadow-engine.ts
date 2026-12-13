import {
  LIMIT_WINDOW_MS,
  SPLIT_DELAY_MS,
  limitOutcome,
  type Candle,
  type Leg,
  type ShadowRecord,
} from '../rules/shadow'
import { poolOhlcvLive, solPriceUsd } from './coingecko/rest'
import { getOrder } from './jupiter'
import { allShadows, saveShadow } from './shadow-store'

const TICK_MS = 60_000
/** A quote taken later than this after its planned time no longer prices the plan, so the step is reported missing. */
const LATE_MS = 3 * 60_000
/** Candles are read a little after the window closes, so the last minute is published. */
const CANDLE_DELAY_MS = 2 * 60_000
const GIVE_UP_MS = 60 * 60_000

const ratio = (part: bigint, whole: bigint) => Number((part * 1_000_000n) / whole) / 1_000_000

/** A real Jupiter quote (no wallet, nothing signed) for `raw` of the trade's input, as tokens and USD. */
async function quoteLeg(r: ShadowRecord, raw: bigint): Promise<Leg> {
  const order = await getOrder({ amount: raw.toString(), inputMint: r.inputMint, outputMint: r.outputMint })
  const share = ratio(raw, BigInt(r.amountRaw))
  if (r.side === 'buy') return { tokens: Number(order.outAmount) / 10 ** r.decimals, usd: r.usd * share }
  let usd: number
  if (r.payIn === 'sol') {
    const sol = (await solPriceUsd()).value.solana?.usd
    if (typeof sol !== 'number' || !(sol > 0)) throw new Error('no SOL price')
    usd = (Number(order.outAmount) / 1e9) * sol
  } else usd = Number(order.outAmount) / 1e6
  return { tokens: r.tokens * share, usd }
}

/** Start a shadow for a confirmed swap: the first half of the split is priced right away. */
export async function startShadow(r: ShadowRecord) {
  saveShadow(r)
  try {
    r.split1 = await quoteLeg(r, BigInt(r.amountRaw) / 2n)
  } catch (error) {
    console.error('shadow split quote failed', String(error))
    r.split1 = 'missed'
  }
  saveShadow(r)
}

async function step(r: ShadowRecord, now: number) {
  const half = BigInt(r.amountRaw) / 2n
  if (r.split2 === undefined && now >= r.at + SPLIT_DELAY_MS) {
    if (now - (r.at + SPLIT_DELAY_MS) > LATE_MS) r.split2 = 'missed'
    else r.split2 = await quoteLeg(r, BigInt(r.amountRaw) - half).catch(() => undefined)
  }
  if (r.fallback === undefined && now >= r.at + LIMIT_WINDOW_MS) {
    if (now - (r.at + LIMIT_WINDOW_MS) > LATE_MS) r.fallback = 'missed'
    else r.fallback = await quoteLeg(r, BigInt(r.amountRaw)).catch(() => undefined)
  }
  if (r.limit === undefined && now >= r.at + LIMIT_WINDOW_MS + CANDLE_DELAY_MS) {
    try {
      const res = await poolOhlcvLive(r.pool, 1, 30)
      const candles = res.value.data.attributes.ohlcv_list as Candle[]
      const outcome = limitOutcome(r.side, r.limitPrice, candles, r.at, r.at + LIMIT_WINDOW_MS)
      if (outcome !== 'unknown' || now - r.at > GIVE_UP_MS) r.limit = outcome
    } catch (error) {
      if (now - r.at > GIVE_UP_MS) r.limit = 'unknown'
      else console.error('shadow candles failed', String(error))
    }
  }
  if (r.split1 === undefined && now - r.at > LATE_MS) r.split1 = 'missed'
  saveShadow(r)
}

const finished = (r: ShadowRecord) =>
  r.split1 !== undefined && r.split2 !== undefined && r.fallback !== undefined && r.limit !== undefined

let running = false

/** Every minute, take the quotes and candle checks that have come due. */
export function startShadowEngine() {
  setInterval(() => {
    if (running) return
    running = true
    void (async () => {
      const now = Date.now()
      for (const r of allShadows()) {
        if (finished(r) || now - r.at > GIVE_UP_MS + LATE_MS) continue
        try {
          await step(r, now)
        } catch (error) {
          console.error('shadow step failed', String(error))
        }
      }
    })().finally(() => {
      running = false
    })
  }, TICK_MS).unref()
}
