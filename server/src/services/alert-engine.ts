import { exitAlertText, hit, nextPeak, trailHit } from '../rules/exits'
import { activeExit, markHit, setPeak } from './exit-store'
import { buildAlert, followedBuyAlert, inCooldown, MIN_HELD_USD, priceDrop } from '../rules/alerts'
import { shortAddress } from '../rules/format'
import { buildSummary, isSummaryTime, istDay } from '../rules/summary'
import { followedBuys } from './smart-money'
import { listFollows } from './user-store'
import { tokenPools, walletBalances } from './coingecko/rest'
import { liquidityChange1h, recordLiquidity } from './liquidity-history'
import {
  addAlert,
  alertPrefs,
  hasSeenBuy,
  lastSummaryDay,
  markSeenBuy,
  markSummaryDay,
  pushTokenOf,
  recentFor,
  watchedUsers,
} from './alert-store'
import { recordPrice, priceSamples } from './price-history'
import { sendPush } from './push'
import { num } from './token-safety'

const TICK_MS = 60_000
const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'

async function checkUser(user: string) {
  const balances = (await walletBalances(user)).value.data.attributes.balances
  const now = Date.now()
  const prefs = alertPrefs(user)

  for (const b of balances) {
    const valueUsd = num(b.value_usd)
    const price = num(b.price_usd)
    if (b.token_type !== 'spl' || b.address === WRAPPED_SOL || valueUsd === null || valueUsd < MIN_HELD_USD) continue
    if (price === null) continue

    recordPrice(b.address, price, now)

    // Exit alerts fire once, at the price targets the person set; the sell itself is their tap.
    const exit = activeExit(user, b.address)
    const peak = exit ? nextPeak(exit.peakPriceUsd ?? exit.basePriceUsd, price) : 0
    if (exit) setPeak(user, b.address, peak)
    const fixed = exit ? hit({ slPriceUsd: exit.slPriceUsd, tpPriceUsd: exit.tpPriceUsd }, price) : null
    const reached = fixed ?? (exit && trailHit(peak, price, exit.trailPct ?? null) ? ('trail' as const) : null)
    if (exit && reached) {
      markHit(user, b.address, reached)
      const text = exitAlertText(reached, b.symbol, exit.tpPct, exit.slPct, exit.trailPct ?? null)
      addAlert({
        ...text,
        at: now,
        mint: b.address,
        symbol: b.symbol,
        type: reached === 'tp' ? 'take_profit' : 'stop_loss',
        user,
      })
      const to = pushTokenOf(user)
      if (to)
        void sendPush({
          body: text.caption,
          categoryId: 'held_drop',
          data: { mint: b.address, symbol: b.symbol },
          title: text.title,
          to,
        })
    }
    const drop = prefs.drop ? priceDrop(priceSamples(b.address), now) : null

    let pullPct: number | null = null
    try {
      const pools = (await tokenPools(b.address)).value.data
      const top = [...pools].sort(
        (a, c) => (num(c.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
      )[0]
      const liquidity = top ? num(top.attributes.reserve_in_usd) : null
      if (top && liquidity !== null) recordLiquidity(top.attributes.address, liquidity, now)
      pullPct = top ? liquidityChange1h(top.attributes.address) : null
    } catch {
      pullPct = null
    }

    const alert = buildAlert({ drop, pullPct: prefs.pull ? pullPct : null, symbol: b.symbol, valueUsd })
    if (!alert) continue
    const earlier = recentFor(user, b.address).map((a) => ({ at: a.at, type: a.type }))
    if (inCooldown(earlier, alert.type, now)) continue

    addAlert({ ...alert, at: now, mint: b.address, symbol: b.symbol, user })
    const to = pushTokenOf(user)
    if (to)
      void sendPush({
        body: alert.caption,
        categoryId: 'held_drop',
        data: { mint: b.address, symbol: b.symbol },
        title: alert.title,
        to,
      })
  }
}

/** N3: a followed wallet bought. One lookup for everyone's follows, then each person gets each buy once. */
async function checkFollowed() {
  const watchers = watchedUsers().filter((u) => alertPrefs(u).followed && listFollows(u).length > 0)
  if (watchers.length === 0) return
  const buys = await followedBuys(new Set(watchers.flatMap((u) => listFollows(u))))

  for (const user of watchers) {
    const mine = new Set(listFollows(user))
    for (const buy of buys) {
      if (!mine.has(buy.wallet)) continue
      const key = `${buy.wallet}:${buy.mint}:${buy.at}`
      if (hasSeenBuy(user, key)) continue
      markSeenBuy(user, key)
      const text = followedBuyAlert({
        amountUsd: buy.amountUsd,
        latePct: buy.latePct,
        soldPct: buy.soldPct,
        symbol: buy.symbol,
        wallet: buy.walletLabel ?? shortAddress(buy.wallet),
      })
      addAlert({
        ...text,
        at: buy.at,
        label: buy.label,
        mint: buy.mint,
        symbol: buy.symbol,
        type: 'followed_buy',
        user,
      })
      const to = pushTokenOf(user)
      if (to)
        void sendPush({
          body: text.caption,
          categoryId: buy.label === 'danger' ? undefined : 'followed_buy',
          data: { mint: buy.mint, symbol: buy.symbol },
          title: text.title,
          to,
        })
    }
  }
}

/** N6: once a day from 9:00 IST, a card with what the person holds and how it moved overnight. */
async function checkSummary(user: string, now: number) {
  const day = istDay(now)
  if (!alertPrefs(user).summary || lastSummaryDay(user) === day) return
  const balances = (await walletBalances(user)).value.data.attributes.balances
  const summary = buildSummary(
    balances.flatMap((b) => {
      const valueUsd = num(b.value_usd)
      return b.token_type === 'spl' && b.address !== WRAPPED_SOL && valueUsd !== null
        ? [{ change24hPct: num(b.h24_price_change_percentage), symbol: b.symbol, valueUsd }]
        : []
    }),
  )
  // Mark the day either way: no tokens overnight means no summary today, and we do not ask again.
  markSummaryDay(user, day)
  if (!summary) return
  addAlert({ ...summary, at: now, label: null, mint: '', symbol: '', type: 'morning_summary', user })
  const to = pushTokenOf(user)
  if (to) void sendPush({ body: summary.caption, data: { screen: 'portfolio' }, title: summary.title, to })
}

let running = false

async function tick() {
  if (running) return
  running = true
  try {
    for (const user of watchedUsers()) {
      try {
        await checkUser(user)
      } catch (error) {
        console.error('alert check failed', user.slice(0, 6), error)
      }
    }
    const now = Date.now()
    if (isSummaryTime(now)) {
      for (const user of watchedUsers()) {
        await checkSummary(user, now).catch((error) => console.error('summary failed', user.slice(0, 6), error))
      }
    }
    await checkFollowed().catch((error) => console.error('followed check failed', error))
  } finally {
    running = false
  }
}

export function startAlertEngine() {
  setInterval(() => void tick(), TICK_MS).unref()
  void tick()
}
