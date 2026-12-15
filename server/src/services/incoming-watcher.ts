import { hasActivitySignature } from './activity-store'
import { watchedUsers } from './alert-store'
import { solPriceUsd } from './coingecko/rest'
import { perpLogsOf } from './perp-store'
import { tradesOf } from './trade-store'
import { recentSignatures } from './transfer-build'
import { transfersOf } from './transfer-store'
import { inspectTransactions } from './tx-enrich'
import { notifyTransaction } from './tx-notify'

const POLL_MS = 30_000
const MAX_WALLETS_PER_TICK = 40

/** Last seen Mainnet signature per wallet so only brand-new transactions trigger incoming push alerts. */
const cursors = new Map<string, string>()

function alreadyKnown(wallet: string, signature: string): boolean {
  if (hasActivitySignature(wallet, signature)) return true
  if (transfersOf(wallet).some((t) => t.signature === signature)) return true
  if (tradesOf(wallet).some((t) => t.signature === signature)) return true
  if (perpLogsOf(wallet).some((p) => p.signature === signature)) return true
  return false
}

export async function checkIncomingForWallet(wallet: string, solUsd: number | null): Promise<number> {
  const sigs = await recentSignatures(wallet, 8)
  if (sigs.length === 0) return 0

  const newest = sigs[0]!.signature
  const prev = cursors.get(wallet)
  cursors.set(wallet, newest)

  // First sight of this wallet: establish baseline without replaying old history.
  if (!prev) return 0
  if (prev === newest) return 0

  const fresh: string[] = []
  for (const s of sigs) {
    if (s.signature === prev) break
    if (s.err === null && !alreadyKnown(wallet, s.signature)) {
      fresh.push(s.signature)
    }
  }
  if (fresh.length === 0) return 0

  const decoded = await inspectTransactions(wallet, fresh, solUsd, 8)
  let notified = 0
  // Oldest new tx first so notifications arrive in chronological order.
  for (const sig of [...fresh].reverse()) {
    const info = decoded.get(sig)
    if (!info || !info.ok || info.kind !== 'received') continue
    const usdPart = info.usd !== null && info.usd >= 0.01 ? ` ($${info.usd.toFixed(2)})` : ''
    const feePart = info.feeSol !== null ? ` Network fee was ${info.feeSol.toFixed(6).replace(/\.?0+$/, '')} SOL.` : ''
    const fromPart = info.subtitle ?? 'Incoming Solana transfer'
    notifyTransaction({
      caption: `${fromPart}${usdPart}. Funds are now available in your Pulse Wallet.${feePart}`,
      cluster: 'mainnet',
      mint: info.symbol ?? 'SOL',
      screen: 'history',
      signature: sig,
      symbol: info.symbol ?? 'SOL',
      title: info.title,
      wallet,
    })
    notified++
  }
  return notified
}

/**
 * Background watcher: polls Mainnet signatures every 30s for every user with alerts enabled,
 * and fires an Alerts inbox entry + Firebase FCM push whenever external SOL or SPL tokens arrive
 * (even while the user's phone is locked or closed).
 */
export function startIncomingWatcher(intervalMs = POLL_MS) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      const users = watchedUsers().slice(0, MAX_WALLETS_PER_TICK)
      if (users.length === 0) return
      const solUsd = await solPriceUsd()
        .then((r) => r.value.solana?.usd ?? null)
        .catch(() => null)
      for (const wallet of users) {
        try {
          await checkIncomingForWallet(wallet, solUsd)
        } catch {
          // Skip transient RPC failure for this wallet; retry next tick.
        }
      }
    } finally {
      running = false
    }
  }

  const timer = setInterval(() => void tick(), intervalMs)
  timer.unref()
  // Delay initial baseline slightly so startup stays snappy.
  setTimeout(() => void tick(), 5_000).unref()
  return timer
}
