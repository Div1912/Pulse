import { exitAlertText, hit, nextPeak, trailHit } from '../rules/exits'
import { activeExit, markHit, setPeak } from './exit-store'
import { buildAlert, followedBuyAlert, inCooldown, MIN_HELD_USD, priceDrop } from '../rules/alerts'
import { shortAddress } from '../rules/format'
import { buildSummary, isSummaryTime, istDay } from '../rules/summary'
import { followedBuys } from './smart-money'
import { listFollows } from './user-store'
import { tokenPools, walletBalances } from './coingecko/rest'
import { liquidityChange1h, liquidityChangeLive, recordLiquidity } from './liquidity-history'
import { startOhlcvStream } from './coingecko/ohlcv-stream'
import { TokenStream, type TokenTick } from './coingecko/stream'
import { env } from '../env'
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

/** What each watched user holds (from the last poll), so live price ticks can be checked against it. */
interface Held {
  symbol: string
  valueUsd: number
  /** Price when `valueUsd` was read, to scale the value with live prices. */
  priceUsd: number
}
const held = new Map<string, Map<string, Held>>()

/**
 * One held token at one price: exits (TP / SL / trailing), the −15 % drop and the liquidity pull. Called by the 60 s
 * poll and by every live tick from the CoinGecko stream; cooldowns and one-shot exits keep it from firing twice.
 */
function evaluate(user: string, mint: string, h: Held, price: number, pullPct: number | null, now: number) {
  const prefs = alertPrefs(user)
  const valueUsd = h.priceUsd > 0 ? (h.valueUsd * price) / h.priceUsd : h.valueUsd

  // Exit alerts fire once, at the price targets the person set; the sell itself is their tap.
  const exit = activeExit(user, mint)
  const peak = exit ? nextPeak(exit.peakPriceUsd ?? exit.basePriceUsd, price) : 0
  if (exit) setPeak(user, mint, peak)
  const fixed = exit ? hit({ slPriceUsd: exit.slPriceUsd, tpPriceUsd: exit.tpPriceUsd }, price) : null
  const reached = fixed ?? (exit && trailHit(peak, price, exit.trailPct ?? null) ? ('trail' as const) : null)
  if (exit && reached) {
    markHit(user, mint, reached)
    const base = exitAlertText(reached, h.symbol, exit.tpPct, exit.slPct, exit.trailPct ?? null)
    // A Jupiter order sells by itself; the alert says so instead of asking for a tap.
    const text = exit.orderId ? { ...base, caption: 'Your Jupiter order is selling it' } : base
    addAlert({ ...text, at: now, mint, symbol: h.symbol, type: reached === 'tp' ? 'take_profit' : 'stop_loss', user })
    const to = pushTokenOf(user)
    if (to)
      void sendPush({
        body: text.caption,
        categoryId: exit.orderId ? undefined : 'held_drop',
        data: { mint, symbol: h.symbol },
        title: text.title,
        to,
      })
  }

  // The live price counts as the newest sample even when history keeps one sample per 30 s.
  const drop = prefs.drop ? priceDrop([...priceSamples(mint), { at: now, price }], now) : null
  const alert = buildAlert({ drop, pullPct: prefs.pull ? pullPct : null, symbol: h.symbol, valueUsd })
  if (!alert) return
  const earlier = recentFor(user, mint).map((a) => ({ at: a.at, type: a.type }))
  if (inCooldown(earlier, alert.type, now)) return

  addAlert({ ...alert, at: now, mint, symbol: h.symbol, user })
  const to = pushTokenOf(user)
  if (to)
    void sendPush({
      body: alert.caption,
      categoryId: 'held_drop',
      data: { mint, symbol: h.symbol },
      title: alert.title,
      to,
    })
}

async function checkUser(user: string) {
  const balances = (await walletBalances(user)).value.data.attributes.balances
  const now = Date.now()
  const mine = new Map<string, Held>()

  for (const b of balances) {
    const valueUsd = num(b.value_usd)
    const price = num(b.price_usd)
    if (b.token_type !== 'spl' || b.address === WRAPPED_SOL || valueUsd === null || valueUsd < MIN_HELD_USD) continue
    if (price === null) continue
    const h: Held = { priceUsd: price, symbol: b.symbol, valueUsd }
    mine.set(b.address, h)
    recordPrice(b.address, price, now)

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

    evaluate(user, b.address, h, price, pullPct, now)
  }
  held.set(user, mine)
}

/** A live price from the CoinGecko stream: check every user who holds that token, right away. */
export function onTick(tick: TokenTick) {
  recordPrice(tick.mint, tick.priceUsd, tick.at)
  let pullPct: number | null = null
  if (tick.pool && tick.reserveUsd !== null) {
    pullPct = liquidityChangeLive(tick.pool, tick.reserveUsd, tick.at)
    recordLiquidity(tick.pool, tick.reserveUsd, tick.at)
  }
  for (const [user, mine] of held) {
    const h = mine.get(tick.mint)
    if (!h) continue
    try {
      evaluate(user, tick.mint, h, tick.priceUsd, pullPct, tick.at)
    } catch (error) {
      console.error('live alert check failed', user.slice(0, 6), error)
    }
  }
}

let stream: TokenStream | null = null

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
    const users = new Set(watchedUsers())
    for (const user of held.keys()) if (!users.has(user)) held.delete(user)
    for (const user of users) {
      try {
        await checkUser(user)
      } catch (error) {
        console.error('alert check failed', user.slice(0, 6), error)
      }
    }
    // Stream live prices for every token someone holds (up to 100).
    stream?.setTokens([...held.values()].flatMap((m) => [...m.keys()]))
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
  // Live prices need a paid CoinGecko plan; on the demo key the 60 s poll does all the work.
  if (env.coingeckoHeader === 'x-cg-pro-api-key' && process.env.COINGECKO_STREAM !== 'off') {
    stream = new TokenStream(env.coingeckoKey, onTick)
    stream.start()
    startOhlcvStream(env.coingeckoKey)
    console.log('Alerts: live prices from the CoinGecko WebSocket, 60 s poll as backup')
    console.log('Predict: live candles from the CoinGecko WebSocket')
  } else {
    console.log('Alerts: 60 s poll (CoinGecko WebSocket needs a paid plan)')
  }
  setInterval(() => void tick(), TICK_MS).unref()
  void tick()
}
