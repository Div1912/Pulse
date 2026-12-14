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

async function loadCandlesFor(perpSymbol: string | null, mint: string | null): Promise<LensCandle[]> {
  if (perpSymbol) {
    const c = await perpCandles(perpSymbol, '1d').catch(() => [])
    if (c.length > 0) return c
  }
  if (mint) {
    const pools = await tokenPools(mint).catch(() => null)
    const main = pools ? pickMainPool(pools.value.data, mint) : null
    if (main) {
      const ohlcv = await poolOhlcv(main.attributes.address, 'minute', 15, 96).catch(() => null)
      return ohlcv?.value.data.attributes.ohlcv_list ?? []
    }
  }
  return []
}

export async function runLensWatcherTick(nowMs = Date.now()): Promise<void> {
  const wallets = allLensWallets()
  if (wallets.length === 0) return

  const candleMemo = new Map<string, Promise<LensCandle[]>>()
  const candlesOf = (perpSymbol: string | null, mint: string | null) => {
    const key = `${perpSymbol ?? ''}:${mint ?? ''}`
    let p = candleMemo.get(key)
    if (!p) {
      p = loadCandlesFor(perpSymbol, mint)
      candleMemo.set(key, p)
    }
    return p
  }

  for (const wallet of wallets) {
    const open = journalOf(wallet).filter((e) => e.resolvedAt === null)
    for (const item of open) {
      const candles = await candlesOf(item.perpSymbol, item.mint)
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
