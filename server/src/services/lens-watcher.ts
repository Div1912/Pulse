import type { LensJournalEntry } from '../api-types'
import type { LensCandle } from '../rules/lens'
import { collectMinuteCandles } from '../rules/lens-candles'
import { lensScanRange, resolveLensEntry } from '../rules/lens-shadow'
import { pickMainPool } from '../rules/main-pool'
import { addAlert, isEnabled, pushTokenOf } from './alert-store'
import { poolMinuteCandlesBefore, tokenPools } from './coingecko/rest'
import { allLensWallets, journalOf, updateJournalEntry } from './lens-store'
import { perpMinuteCandles } from './phoenix'
import { sendPush } from './push'

const INTERVAL_MS = 60_000
const SOL_MINT = 'So11111111111111111111111111111111111111112'

interface Loaded {
  candles: LensCandle[]
  /** False when the fetch could not reach back to the checkpoint (page cap or an upstream error). */
  complete: boolean
}

/** 1-minute candles only, for the whole tracking window; no coarser fallback. */
async function loadCandlesFor(
  perpSymbol: string | null,
  mint: string | null,
  fromSec: number,
  toSec: number,
): Promise<Loaded> {
  if (perpSymbol) {
    try {
      const c = await perpMinuteCandles(perpSymbol, fromSec, toSec)
      if (c.length > 0) return { candles: c, complete: true }
    } catch {
      // fall through to the spot pool, if the setup has one
    }
  }
  if (!mint) return { candles: [], complete: false }
  try {
    const pools = await tokenPools(mint)
    const main = pickMainPool(pools.value.data, mint)
    if (!main) return { candles: [], complete: false }
    const pool = main.attributes.address
    const res = await collectMinuteCandles(
      async (beforeSec, limit) => (await poolMinuteCandlesBefore(pool, beforeSec, limit)).data.attributes.ohlcv_list,
      fromSec,
      toSec,
    )
    return { candles: res.candles, complete: res.complete }
  } catch {
    return { candles: [], complete: false }
  }
}

/** Only confirmed real trades (plus explicit Skip & Track, Practice, and active Limits) should be watched (0.4). */
export function isWatchableLensEntry(entry: LensJournalEntry): boolean {
  if (entry.resolvedAt !== null) return false
  if (
    entry.decision === 'confirmed' ||
    entry.decision === 'skipped' ||
    entry.decision === 'practice' ||
    entry.decision === 'limit'
  ) {
    return true
  }
  if (entry.decision === 'executed' && Boolean(entry.txSignature)) return true
  return false
}

export async function runLensWatcherTick(nowMs = Date.now()): Promise<void> {
  const wallets = allLensWallets()
  if (wallets.length === 0) return

  // Entries of the same market with the same starting point share one fetch.
  const memo = new Map<string, Promise<Loaded>>()
  const candlesOf = (item: LensJournalEntry) => {
    const { fromSec, toSec } = lensScanRange(item, nowMs)
    const key = `${item.perpSymbol ?? ''}:${item.mint ?? ''}:${fromSec}:${toSec}`
    let p = memo.get(key)
    if (!p) {
      p = loadCandlesFor(item.perpSymbol, item.mint, fromSec, toSec)
      memo.set(key, p)
    }
    return p
  }

  for (const wallet of wallets) {
    const open = journalOf(wallet).filter(isWatchableLensEntry)
    for (const item of open) {
      const loaded = await candlesOf(item)
      // A fetch that returned nothing at all is an upstream problem, not "no trades": leave the checkpoint where it is
      // unless it is the normal empty case for a complete fetch.
      const res = resolveLensEntry(item, loaded.candles, nowMs, { complete: loaded.complete })
      if (!res.changed) continue

      updateJournalEntry(wallet, item.id, () => res.entry)

      if (res.alert && isEnabled(wallet)) {
        addAlert({
          at: nowMs,
          caption: res.alert.caption,
          mint: item.mint ?? SOL_MINT,
          symbol: item.symbol,
          title: res.alert.title,
          type: 'lens_outcome',
          user: wallet,
        })
        const token = pushTokenOf(wallet)
        if (token) {
          await sendPush({
            body: res.alert.caption,
            data: { route: '/lens/history', screen: 'lens_history', type: 'lens_outcome' },
            title: res.alert.title,
            to: token,
          }).catch(() => undefined)
        }
      }
    }
  }
}

export function startLensWatcher() {
  setInterval(() => {
    void runLensWatcherTick().catch((err) => console.error('lens watcher tick failed', err))
  }, INTERVAL_MS)
}
