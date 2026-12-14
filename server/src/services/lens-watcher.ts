import type { LensCandle } from '../rules/lens'
import { resolveLensEntry } from '../rules/lens-shadow'
import { pickMainPool } from '../rules/main-pool'
import { addAlert, isEnabled, pushTokenOf } from './alert-store'
import { poolOhlcv, tokenPools } from './coingecko/rest'
import { allLensWallets, journalOf, updateJournalEntry } from './lens-store'
import { perpCandles } from './phoenix'
import { sendPush } from './push'

const INTERVAL_MS = 60_000
const SOL_MINT = 'So11111111111111111111111111111111111111112'

/** Phoenix and CoinGecko candles reach back about 24 h at 15 min; a tracked setup lives for 48 h. */
const FINE_WINDOW_MS = 22 * 3_600_000

async function loadCandlesFor(perpSymbol: string | null, mint: string | null, ageMs: number): Promise<LensCandle[]> {
  const old = ageMs > FINE_WINDOW_MS
  if (perpSymbol) {
    // Past a day, fall back to 1 h candles (7 d of them) so the whole 48 h window is still covered.
    const c = await perpCandles(perpSymbol, old ? '7d' : '1d').catch(() => [])
    if (c.length > 0) return c
  }
  if (mint) {
    const pools = await tokenPools(mint).catch(() => null)
    const main = pools ? pickMainPool(pools.value.data, mint) : null
    if (main) {
      const ohlcv = await poolOhlcv(
        main.attributes.address,
        old ? 'hour' : 'minute',
        old ? 1 : 15,
        old ? 72 : 96,
      ).catch(() => null)
      return ohlcv?.value.data.attributes.ohlcv_list ?? []
    }
  }
  return []
}

export async function runLensWatcherTick(nowMs = Date.now()): Promise<void> {
  const wallets = allLensWallets()
  if (wallets.length === 0) return

  const candleMemo = new Map<string, Promise<LensCandle[]>>()
  const candlesOf = (perpSymbol: string | null, mint: string | null, ageMs: number) => {
    const key = `${perpSymbol ?? ''}:${mint ?? ''}:${ageMs > FINE_WINDOW_MS ? 'old' : 'new'}`
    let p = candleMemo.get(key)
    if (!p) {
      p = loadCandlesFor(perpSymbol, mint, ageMs)
      candleMemo.set(key, p)
    }
    return p
  }

  for (const wallet of wallets) {
    const open = journalOf(wallet).filter((e) => e.resolvedAt === null)
    for (const item of open) {
      const candles = await candlesOf(item.perpSymbol, item.mint, nowMs - item.createdAt)
      const res = resolveLensEntry(item, candles, nowMs)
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
