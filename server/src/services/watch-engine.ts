import type { WatchCandidate, WatchSnapshot, WatchTarget } from '../api-types'
import { mergeHoldings, solHolding, WRAPPED_SOL } from '../rules/holdings'
import { pickMainPool } from '../rules/main-pool'
import { fundingAlert } from '../rules/perps'
import { computeWatchSnapshot, shouldPushWatchUpdate } from '../rules/watch'
import { accountFor } from '../routes/perps'
import { pushTokenOf } from './alert-store'
import { solPriceUsd, tokenPools, walletBalances } from './coingecko/rest'
import { activeExit, exitsOf } from './exit-store'
import { journalOf } from './lens-store'
import { perpMarket, perpMarkets } from './phoenix'
import { bookOf } from './practice-store'
import { sendPush } from './push'
import { solBalanceLamports } from './solana-rpc'
import { num } from './token-safety'
import { allWatchWallets, updateWatchSession, watchesOf, type StoredWatchSession } from './watch-store'

const TICK_MS = 30_000
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

interface EvalContext {
  perpAccount?: Awaited<ReturnType<typeof accountFor>> | null
  perpMarkets?: Awaited<ReturnType<typeof perpMarkets>> | null
  poolPriceMemo: Map<string, number | null>
  solUsd?: number | null
}

async function spotPriceUsd(mint: string, ctx: EvalContext): Promise<number | null> {
  if (mint === USDC_MINT) return 1
  if (ctx.poolPriceMemo.has(mint)) return ctx.poolPriceMemo.get(mint) ?? null
  if (mint === WRAPPED_SOL) {
    if (ctx.solUsd === undefined) {
      ctx.solUsd = await solPriceUsd()
        .then((r) => r.value.solana?.usd ?? null)
        .catch(() => null)
    }
    ctx.poolPriceMemo.set(mint, ctx.solUsd ?? null)
    return ctx.solUsd ?? null
  }
  const price = await tokenPools(mint)
    .then((r) => num(pickMainPool(r.value.data, mint)?.attributes.base_token_price_usd))
    .catch(() => null)
  ctx.poolPriceMemo.set(mint, price)
  return price
}

async function loadMarkets(ctx: EvalContext) {
  if (ctx.perpMarkets === undefined) {
    ctx.perpMarkets = await perpMarkets().catch(() => null)
  }
  return ctx.perpMarkets
}

async function loadPerpAccount(wallet: string, ctx: EvalContext) {
  if (ctx.perpAccount === undefined) {
    ctx.perpAccount = await accountFor(wallet, 'protect').catch(() => null)
  }
  return ctx.perpAccount
}

export async function listWatchCandidates(wallet: string, nowMs = Date.now()): Promise<WatchCandidate[]> {
  const ctx: EvalContext = { poolPriceMemo: new Map() }
  const activeIds = new Map<string, string>()
  for (const s of watchesOf(wallet, nowMs)) {
    if (s.status === 'active') activeIds.set(`${s.target.kind}:${s.target.targetId}`, s.id)
  }

  const out: WatchCandidate[] = []
  const seenKey = new Set<string>()
  const pushCandidate = (target: WatchTarget, markPrice: number | null, overridePnlUsd?: number | null) => {
    const key = `${target.kind}:${target.targetId}`
    if (seenKey.has(key)) return
    seenKey.add(key)
    out.push({
      activeWatchId: activeIds.get(key) ?? null,
      snapshot: computeWatchSnapshot(target, markPrice, { evaluatedAt: nowMs, overridePnlUsd }),
      target,
    })
  }

  // 1. Live Phoenix perps
  const acc = await loadPerpAccount(wallet, ctx)
  for (const p of acc?.positions ?? []) {
    const target: WatchTarget = {
      entryPrice: p.entryPrice,
      fundingAlert: p.funding?.alert ?? false,
      fundingDailyUsd: p.funding?.dailyUsd ?? null,
      fundingPaidUsd: null,
      kind: 'perp',
      leverage: null,
      liquidationPrice: p.liquidationPrice,
      marginUsd: p.marginUsd,
      mint: null,
      perpSymbol: p.symbol,
      quantity: p.size,
      side: p.side,
      stopLoss: p.stopLoss,
      subtitle: 'Phoenix Perp',
      symbol: p.symbol,
      takeProfit: p.takeProfit,
      targetId: `${p.symbol}:${p.subaccountIndex}`,
    }
    pushCandidate(target, p.markPrice, p.pnlUsd)
  }

  // 2. Practice perps & Practice spot positions
  const book = bookOf(wallet)
  if ((book.perps ?? []).length > 0) {
    const markets = await loadMarkets(ctx)
    for (const p of book.perps ?? []) {
      const m = markets?.find((x) => x.symbol.toLowerCase() === p.symbol.toLowerCase()) ?? null
      const mark = m?.markPrice ?? null
      const f = m && mark ? fundingAlert('protect', p, m.fundingPerInterval, m.fundingIntervalHours, mark) : null
      const target: WatchTarget = {
        entryPrice: p.entry,
        fundingAlert: f?.alert ?? false,
        fundingDailyUsd: f?.dailyUsd ?? null,
        fundingPaidUsd: p.fundingUsd ?? 0,
        kind: 'practice_perp',
        leverage: p.leverage,
        liquidationPrice: p.liquidation,
        marginUsd: p.marginUsd,
        mint: null,
        perpSymbol: p.symbol,
        quantity: p.size,
        side: p.side,
        stopLoss: p.stopLoss,
        subtitle: `Practice Perp · ${p.leverage}x`,
        symbol: p.symbol,
        takeProfit: p.takeProfit,
        targetId: p.id,
      }
      pushCandidate(target, mark)
    }
  }

  const lotsByMint = new Map<string, { costUsd: number; symbol: string; tokens: number }>()
  for (const l of book.lots) {
    const prev = lotsByMint.get(l.mint)
    if (prev) {
      prev.costUsd += l.costUsd
      prev.tokens += l.tokens
    } else {
      lotsByMint.set(l.mint, { costUsd: l.costUsd, symbol: l.symbol, tokens: l.tokens })
    }
  }
  for (const [mint, lot] of lotsByMint) {
    if (!(lot.tokens > 0)) continue
    const mark = await spotPriceUsd(mint, ctx)
    const exit = activeExit(wallet, mint)
    const entry = lot.costUsd / lot.tokens
    const target: WatchTarget = {
      entryPrice: entry,
      kind: 'practice_spot',
      leverage: null,
      liquidationPrice: null,
      marginUsd: lot.costUsd,
      mint,
      perpSymbol: null,
      quantity: lot.tokens,
      side: 'spot',
      stopLoss: exit?.slPriceUsd ?? null,
      subtitle: 'Practice Spot',
      symbol: lot.symbol,
      takeProfit: exit?.tpPriceUsd ?? null,
      targetId: mint,
      trailPct: exit?.trailPct ?? null,
    }
    pushCandidate(target, mark)
  }

  // 3. Active Spot positions (with Exits first, then other non-USDC holdings >= $1)
  const exits = exitsOf(wallet).filter((e) => e.status === 'active')
  const exitMints = new Set(exits.map((e) => e.mint))
  for (const e of exits) {
    const mark = await spotPriceUsd(e.mint, ctx)
    const target: WatchTarget = {
      entryPrice: e.basePriceUsd,
      kind: 'spot',
      leverage: null,
      liquidationPrice: null,
      marginUsd: null,
      mint: e.mint,
      perpSymbol: null,
      quantity: null,
      side: 'spot',
      stopLoss: e.slPriceUsd,
      subtitle: e.trailPct ? `Trailing ${e.trailPct}%` : 'Spot with exits',
      symbol: e.symbol,
      takeProfit: e.tpPriceUsd,
      targetId: e.mint,
      trailPct: e.trailPct ?? null,
    }
    pushCandidate(target, mark)
  }

  const [balRes, lamportsRes, solPrice] = await Promise.allSettled([
    walletBalances(wallet),
    solBalanceLamports(wallet),
    spotPriceUsd(WRAPPED_SOL, ctx),
  ])
  const cgHoldings =
    balRes.status === 'fulfilled'
      ? balRes.value.value.data.attributes.balances.flatMap((b) => {
          const v = num(b.value_usd)
          if (v === null || b.balance === null) return []
          return [
            {
              balance: b.balance,
              change24hPct: num(b.h24_price_change_percentage),
              mint: b.token_type === 'native' ? WRAPPED_SOL : b.address,
              name: b.name,
              pnlUsd: null,
              priceUsd: num(b.price_usd),
              symbol: b.symbol,
              valueUsd: v,
            },
          ]
        })
      : []
  const sol =
    lamportsRes.status === 'fulfilled' && solPrice.status === 'fulfilled' && solPrice.value
      ? solHolding(lamportsRes.value, solPrice.value, null)
      : null
  for (const h of mergeHoldings(cgHoldings, sol).slice(0, 6)) {
    if (h.mint === USDC_MINT || exitMints.has(h.mint) || h.valueUsd < 1) continue
    const qty = Number(h.balance)
    if (!Number.isFinite(qty) || qty <= 0) continue
    const target: WatchTarget = {
      entryPrice: h.priceUsd,
      kind: 'spot',
      leverage: null,
      liquidationPrice: null,
      marginUsd: h.valueUsd,
      mint: h.mint,
      perpSymbol: null,
      quantity: qty,
      side: 'spot',
      stopLoss: null,
      subtitle: 'Spot holding',
      symbol: h.symbol,
      takeProfit: null,
      targetId: h.mint,
    }
    pushCandidate(target, h.priceUsd, 0)
  }

  // 4. Open Trade Lens / Skip & Track setups
  const openLens = journalOf(wallet).filter((e) => e.resolvedAt === null)
  for (const entry of openLens) {
    let mark: number | null = null
    if (entry.perpSymbol) {
      const markets = await loadMarkets(ctx)
      mark = markets?.find((m) => m.symbol.toLowerCase() === entry.perpSymbol!.toLowerCase())?.markPrice ?? null
    }
    if (mark === null && entry.mint) mark = await spotPriceUsd(entry.mint, ctx)

    const targetTp = entry.draft.targets[entry.draft.activeTargetIndex] ?? entry.draft.targets[0] ?? null
    const riskDiff = entry.draft.stopLoss !== null ? Math.abs(entry.arrivalPriceUsd - entry.draft.stopLoss) : 0
    const estQty =
      entry.notionalUsd && entry.arrivalPriceUsd > 0
        ? entry.notionalUsd / entry.arrivalPriceUsd
        : riskDiff > 0
          ? entry.riskBudgetUsd / riskDiff
          : null
    const target: WatchTarget = {
      entryPrice: entry.arrivalPriceUsd,
      kind: 'lens_track',
      leverage: null,
      liquidationPrice: null,
      marginUsd: entry.riskBudgetUsd,
      mint: entry.mint,
      perpSymbol: entry.perpSymbol,
      quantity: estQty,
      side: entry.draft.side,
      stopLoss: entry.draft.stopLoss,
      subtitle: entry.decision === 'skipped' ? 'Skip & Track setup' : 'Trade Lens plan',
      symbol: entry.symbol,
      takeProfit: targetTp,
      targetId: entry.id,
    }
    pushCandidate(target, mark)
  }

  return out
}

export async function refreshWatchSession(
  wallet: string,
  session: StoredWatchSession,
  nowMs: number,
  ctx: EvalContext,
): Promise<{
  session: StoredWatchSession
  snapshot: WatchSnapshot
  status: StoredWatchSession['status']
  target: WatchTarget
}> {
  let target = session.target
  let markPrice: number | null = null
  let overridePnl: number | null = null
  let nextStatus = session.status
  let resolvedNote: string | null = null

  if (target.kind === 'perp') {
    const acc = await loadPerpAccount(wallet, ctx)
    if (acc) {
      const pos = acc.positions.find((p) => `${p.symbol}:${p.subaccountIndex}` === target.targetId)
      if (!pos) {
        nextStatus = 'closed'
        resolvedNote = 'Phoenix position closed'
      } else {
        target = {
          ...target,
          entryPrice: pos.entryPrice,
          fundingAlert: pos.funding?.alert ?? false,
          fundingDailyUsd: pos.funding?.dailyUsd ?? null,
          liquidationPrice: pos.liquidationPrice,
          quantity: pos.size,
          stopLoss: pos.stopLoss,
          takeProfit: pos.takeProfit,
        }
        markPrice = pos.markPrice
        overridePnl = pos.pnlUsd
      }
    }
  } else if (target.kind === 'practice_perp') {
    const book = bookOf(wallet)
    const pos = (book.perps ?? []).find((p) => p.id === target.targetId)
    if (!pos) {
      nextStatus = 'closed'
      const closed = (book.perpCloses ?? []).find((c) => c.id === target.targetId)
      if (closed) {
        overridePnl = closed.pnlUsd
        resolvedNote = `Practice perp ${closed.reason.replace('_', ' ')}`
      } else {
        resolvedNote = 'Practice perp closed'
      }
    } else {
      const markets = await loadMarkets(ctx)
      const m = markets?.find((x) => x.symbol.toLowerCase() === pos.symbol.toLowerCase()) ?? null
      markPrice = m?.markPrice ?? null
      const f =
        m && markPrice ? fundingAlert('protect', pos, m.fundingPerInterval, m.fundingIntervalHours, markPrice) : null
      target = {
        ...target,
        entryPrice: pos.entry,
        fundingAlert: f?.alert ?? false,
        fundingDailyUsd: f?.dailyUsd ?? null,
        fundingPaidUsd: pos.fundingUsd ?? 0,
        liquidationPrice: pos.liquidation,
        marginUsd: pos.marginUsd,
        quantity: pos.size,
        stopLoss: pos.stopLoss,
        takeProfit: pos.takeProfit,
      }
    }
  } else if (target.kind === 'practice_spot') {
    const book = bookOf(wallet)
    const lots = book.lots.filter((l) => l.mint === target.targetId)
    const qty = lots.reduce((s, l) => s + l.tokens, 0)
    const cost = lots.reduce((s, l) => s + l.costUsd, 0)
    if (qty <= 0) {
      nextStatus = 'closed'
      resolvedNote = 'Practice spot closed'
    } else {
      const exit = activeExit(wallet, target.targetId)
      target = {
        ...target,
        entryPrice: cost / qty,
        marginUsd: cost,
        quantity: qty,
        stopLoss: exit?.slPriceUsd ?? target.stopLoss,
        takeProfit: exit?.tpPriceUsd ?? target.takeProfit,
      }
      markPrice = await spotPriceUsd(target.targetId, ctx)
    }
  } else if (target.kind === 'spot') {
    const exit = activeExit(wallet, target.targetId)
    if (exit) {
      target = {
        ...target,
        stopLoss: exit.slPriceUsd,
        takeProfit: exit.tpPriceUsd,
        trailPct: exit.trailPct ?? null,
      }
    }
    markPrice = await spotPriceUsd(target.targetId, ctx)
  } else if (target.kind === 'lens_track') {
    const entry = journalOf(wallet).find((e) => e.id === target.targetId)
    if (entry?.resolvedAt !== null && entry) {
      nextStatus = 'closed'
      overridePnl = entry.track?.hypotheticalNetUsd ?? entry.track?.hypotheticalUsd ?? null
      resolvedNote =
        entry.arrivalPlan.state === 'tp'
          ? 'Setup hit target first'
          : entry.arrivalPlan.state === 'sl'
            ? 'Setup hit stop-loss first'
            : '48h setup window ended'
    } else if (entry) {
      if (entry.perpSymbol) {
        const m = await perpMarket(entry.perpSymbol).catch(() => null)
        markPrice = m?.markPrice ?? null
      }
      if (markPrice === null && entry.mint) markPrice = await spotPriceUsd(entry.mint, ctx)
    }
  }

  if (nextStatus === 'active' && nowMs >= session.expiresAt) {
    nextStatus = 'expired'
    resolvedNote = `${session.durationMin}m watch window ended`
  }

  const snapshot = computeWatchSnapshot(target, markPrice, {
    evaluatedAt: nowMs,
    expiresAt: nextStatus === 'active' ? session.expiresAt : null,
    overridePnlUsd: overridePnl,
    resolvedNote,
  })
  return { session, snapshot, status: nextStatus, target }
}

function tapRouteFor(target: WatchTarget): { mint?: string; route: string; screen: string } {
  if (target.kind === 'perp') return { route: `/perps/${encodeURIComponent(target.symbol)}`, screen: 'perp' }
  if (target.kind === 'practice_perp') return { route: '/perps', screen: 'perps' }
  if (target.kind === 'lens_track') return { route: '/lens/history', screen: 'lens_history' }
  if (target.kind === 'practice_spot')
    return { mint: target.mint ?? undefined, route: '/portfolio', screen: 'portfolio' }
  return { mint: target.mint ?? undefined, route: target.mint ? `/token/${target.mint}` : '/watch', screen: 'token' }
}

export async function runWatchTick(nowMs = Date.now()): Promise<void> {
  const wallets = allWatchWallets()
  if (wallets.length === 0) return

  for (const wallet of wallets) {
    const ctx: EvalContext = { poolPriceMemo: new Map() }
    const active = watchesOf(wallet, nowMs).filter((s) => s.status === 'active')
    for (const s of active) {
      const evaluated = await refreshWatchSession(wallet, s, nowMs, ctx)
      const shouldPush =
        evaluated.status !== 'active' ||
        shouldPushWatchUpdate(s.lastPushedSnapshot, evaluated.snapshot, s.lastPushAt, nowMs)

      updateWatchSession(wallet, s.id, {
        ...(shouldPush ? { lastPushAt: nowMs, lastPushedSnapshot: evaluated.snapshot } : {}),
        snapshot: evaluated.snapshot,
        status: evaluated.status,
        target: evaluated.target,
      })

      if (!shouldPush) continue
      const to = pushTokenOf(wallet)
      if (!to) continue
      const nav = tapRouteFor(evaluated.target)
      await sendPush({
        body: evaluated.snapshot.body,
        channelId: 'trade_watch',
        data: {
          expiresAt: String(s.expiresAt),
          kind: evaluated.target.kind,
          ...(nav.mint ? { mint: nav.mint } : {}),
          progressPct: String(evaluated.snapshot.progressPct),
          route: nav.route,
          screen: nav.screen,
          shortBadge: evaluated.snapshot.shortBadge,
          symbol: evaluated.target.symbol,
          type: 'trade_watch',
          urgency: evaluated.snapshot.urgency,
          watchId: s.id,
          watchStatus: evaluated.status,
        },
        tag: `watch_${s.id}`,
        title: evaluated.snapshot.title,
        to,
      }).catch(() => undefined)
    }
  }
}

export function startWatchEngine() {
  const run = () => void runWatchTick().catch((error) => console.error('watch tick failed', String(error)))
  setInterval(run, TICK_MS).unref()
}
