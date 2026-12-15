import { exitAlertText, hit, nextPeak, trailHit } from '../rules/exits'
import { activeExit, markHit, setPeak } from './exit-store'
import {
  buildAlert,
  followedBuyAlert,
  FOLLOWED_BUY_WINDOW_MS,
  inCooldown,
  MIN_FOLLOWED_BUY_USD,
  MIN_HELD_USD,
  priceDrop,
} from '../rules/alerts'
import { evaluateEntryWatch } from '../rules/lens-check'
import { evaluatePriceAlert } from '../rules/price-alerts'
import { evaluateWatchedWalletTrade } from '../rules/watched-wallet-alerts'
import { shortAddress } from '../rules/format'
import { buildSummary, isSummaryTime, istDay } from '../rules/summary'
import { followedBuys, smartTokensNow } from './smart-money'
import { skrNameOf } from './seeker-identity'
import { listFollows } from './user-store'
import { multiTokens, tokenPools, walletBalances } from './coingecko/rest'
import { allActiveEntryWatches, updateEntryWatch } from './lens-store'
import { allPriceAlertUsers, listPriceAlerts, updatePriceAlert, watchedPriceAlertMints } from './price-alert-store'
import { allWatchedAlertSubscribers } from './watched-wallet-store'
import { liquidityChange1h, liquidityChangeLive, recordLiquidity } from './liquidity-history'
import { startOhlcvStream } from './coingecko/ohlcv-stream'
import { onCreditLevel } from './coingecko/usage'
import { TokenStream, type TokenTick } from './coingecko/stream'
import { TradeStream, type LiveTrade } from './coingecko/trade-stream'
import { isWhale, whaleAlert } from '../rules/trade-alerts'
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

/** Pools streamed over OnchainTrade: the most liquid pool of each held token and of each token smart wallets hold. */
const poolInfo = new Map<string, { mint: string; liquidityUsd: number | null }>()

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

export async function checkUser(user: string) {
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
      if (top) poolInfo.set(top.attributes.address, { liquidityUsd: liquidity, mint: b.address })
      pullPct = top ? liquidityChange1h(top.attributes.address) : null
    } catch {
      pullPct = null
    }

    evaluate(user, b.address, h, price, pullPct, now)
  }
  held.set(user, mine)
}

/** Evaluates every enabled spot price alert targeting `mint` on a live tick or 60s poll (M1). */
export function checkPriceAlertsForMint(mint: string, priceUsd: number, tickAt: number, now = Date.now()) {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) return
  const samples = priceSamples(mint)
  for (const user of allPriceAlertUsers()) {
    for (const alert of listPriceAlerts(user)) {
      if (!alert.enabled || alert.kind !== 'spot' || alert.mint !== mint) continue
      const res = evaluatePriceAlert(alert, priceUsd, tickAt, samples, now)
      if (
        res.fired ||
        res.nextLastPriceUsd !== alert.lastPriceUsd ||
        res.nextEnabled !== alert.enabled ||
        res.nextLastFiredAt !== alert.lastFiredAt
      ) {
        updatePriceAlert(user, alert.id, (cur) => ({
          ...cur,
          enabled: res.nextEnabled,
          lastFiredAt: res.nextLastFiredAt,
          lastPriceUsd: res.nextLastPriceUsd,
        }))
      }
      if (res.fired && res.title && res.caption) {
        addAlert({
          at: now,
          caption: res.caption,
          mint,
          symbol: alert.symbol,
          title: res.title,
          type: 'price_alert',
          user,
        })
        const to = pushTokenOf(user)
        if (to) {
          void sendPush({
            body: res.caption,
            data: { mint, route: `/token/${mint}`, symbol: alert.symbol, type: 'price_alert' },
            title: res.title,
            to,
          })
        }
      }
    }
  }
}

/** 60s backup poll for mints with active price alerts (covers tokens the user doesn't hold or demo-key setups). */
async function pollPriceAlerts() {
  const mints = watchedPriceAlertMints()
  if (mints.length === 0) return
  const now = Date.now()
  for (let i = 0; i < mints.length; i += 30) {
    const chunk = mints.slice(i, i + 30)
    try {
      const map = await multiTokens(chunk)
      for (const [mint, item] of map) {
        const price = item.priceUsd
        if (price !== null && price > 0) {
          recordPrice(mint, price, now)
          checkPriceAlertsForMint(mint, price, now, now)
        }
      }
    } catch {
      // Fallback gracefully until next tick.
    }
  }
}

/** L4: Checks active Watch-entry subscriptions for `mint` on each price tick (fires once, never auto-trades). */
export function checkLensEntryWatches(mint: string, priceUsd: number, now = Date.now()) {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) return
  for (const watch of allActiveEntryWatches()) {
    if (watch.mint !== mint) continue
    const stopOk =
      watch.draft.stopLoss === null ||
      (watch.side === 'long' ? watch.draft.stopLoss < priceUsd : watch.draft.stopLoss > priceUsd)
    const verdict = evaluateEntryWatch(watch, priceUsd, stopOk, now)
    if (verdict.expired) {
      updateEntryWatch(watch.user, watch.id, (cur) => ({ ...cur, active: false }))
      continue
    }
    if (verdict.fire) {
      updateEntryWatch(watch.user, watch.id, (cur) => ({ ...cur, active: false, firedAt: now }))
      const title = `${watch.symbol} entered your entry zone`
      const caption = `Price reached $${priceUsd >= 1 ? priceUsd.toFixed(2) : priceUsd.toPrecision(4)}. Tap to review fresh plan.`
      addAlert({ at: now, caption, mint, symbol: watch.symbol, title, type: 'price_alert', user: watch.user })
      const to = pushTokenOf(watch.user)
      if (to) {
        void sendPush({
          body: caption,
          data: {
            mint,
            route: `/lens?watch=${encodeURIComponent(watch.id)}`,
            symbol: watch.symbol,
            type: 'lens_entry',
          },
          title,
          to,
        })
      }
    }
  }
}

/** A live price from the CoinGecko stream: check every user who holds that token, right away. */
export function onTick(tick: TokenTick) {
  recordPrice(tick.mint, tick.priceUsd, tick.at)
  checkPriceAlertsForMint(tick.mint, tick.priceUsd, tick.at)
  checkLensEntryWatches(tick.mint, tick.priceUsd, tick.at)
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
let tradeStream: TradeStream | null = null

/** A key per wallet, token and 10-minute slot, so a buy alerted live is not alerted again by the 60 s poll. */
const liveBuyKey = (wallet: string, mint: string, at: number) =>
  `live:${wallet}:${mint}:${Math.floor(at / FOLLOWED_BUY_WINDOW_MS)}`
const seenLive = (user: string, wallet: string, mint: string, at: number) =>
  [at - FOLLOWED_BUY_WINDOW_MS, at, at + FOLLOWED_BUY_WINDOW_MS].some((t) =>
    hasSeenBuy(user, liveBuyKey(wallet, mint, t)),
  )

/**
 * One trade from the CoinGecko OnchainTrade stream: a whale sell or buy on a token someone holds, and a followed
 * wallet's buy the moment it lands.
 */
export function onTrade(trade: LiveTrade) {
  const pool = poolInfo.get(trade.pool)
  if (!pool) return
  const now = trade.at

  if (isWhale(trade.volumeUsd, pool.liquidityUsd)) {
    for (const [user, mine] of held) {
      const h = mine.get(pool.mint)
      if (!h || !alertPrefs(user).drop) continue
      const text = whaleAlert({
        heldUsd: h.valueUsd,
        kind: trade.kind,
        liquidityUsd: pool.liquidityUsd,
        symbol: h.symbol,
        volumeUsd: trade.volumeUsd,
      })
      const earlier = recentFor(user, pool.mint).map((a) => ({ at: a.at, type: a.type }))
      if (inCooldown(earlier, text.type, now)) continue
      addAlert({ ...text, at: now, mint: pool.mint, symbol: h.symbol, user })
      const to = pushTokenOf(user)
      if (to)
        void sendPush({
          body: text.caption,
          categoryId: 'held_drop',
          data: { mint: pool.mint, symbol: h.symbol },
          title: text.title,
          to,
        })
    }
  }

  if (trade.wallet) {
    const tokenMatch = smartTokensNow().find((t) => t.mint === pool.mint)
    const symbol = tokenMatch?.symbol ?? shortAddress(pool.mint)
    const txKey = `watched:${trade.wallet}:${pool.mint}:${trade.kind}:${Math.floor(now / FOLLOWED_BUY_WINDOW_MS)}`
    for (const { pref, user } of allWatchedAlertSubscribers()) {
      const verdict = evaluateWatchedWalletTrade(
        pref,
        { mint: pool.mint, side: trade.kind, symbol, txKey, volumeUsd: trade.volumeUsd, wallet: trade.wallet },
        hasSeenBuy(user, txKey),
      )
      if (!verdict.fire || !verdict.title || !verdict.caption) continue
      markSeenBuy(user, txKey)
      addAlert({
        at: now,
        caption: verdict.caption,
        label: tokenMatch?.label ?? null,
        mint: pool.mint,
        symbol,
        title: verdict.title,
        type: 'followed_buy',
        user,
      })
      const to = pushTokenOf(user)
      if (to) {
        void sendPush({
          body: verdict.caption,
          data: { mint: pool.mint, route: `/token/${pool.mint}`, symbol, type: 'watched_wallet' },
          title: verdict.title,
          to,
        })
      }
    }
  }

  if (trade.kind !== 'buy' || !trade.wallet || trade.volumeUsd < MIN_FOLLOWED_BUY_USD) return
  const token = smartTokensNow().find((t) => t.mint === pool.mint)
  if (!token) return
  for (const user of watchedUsers()) {
    if (!alertPrefs(user).followed || !listFollows(user).includes(trade.wallet)) continue
    if (seenLive(user, trade.wallet, pool.mint, now)) continue
    markSeenBuy(user, liveBuyKey(trade.wallet, pool.mint, now))
    // Seconds after their buy, the price is their entry.
    const text = followedBuyAlert({
      amountUsd: trade.volumeUsd,
      latePct: 0,
      symbol: token.symbol,
      wallet: skrNameOf(trade.wallet) ?? shortAddress(trade.wallet),
    })
    addAlert({
      ...text,
      at: now,
      label: token.label,
      mint: pool.mint,
      symbol: token.symbol,
      type: 'followed_buy',
      user,
    })
    const to = pushTokenOf(user)
    if (to)
      void sendPush({
        body: text.caption,
        categoryId: token.label === 'danger' ? undefined : 'followed_buy',
        data: { mint: pool.mint, symbol: token.symbol },
        title: text.title,
        to,
      })
  }
}

/** Most liquid pool of each token smart wallets hold, so followed-wallet buys there stream live. */
async function refreshSmartPools() {
  for (const token of smartTokensNow()) {
    try {
      const pools = (await tokenPools(token.mint)).value.data
      const top = [...pools].sort(
        (a, c) => (num(c.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
      )[0]
      if (top)
        poolInfo.set(top.attributes.address, { liquidityUsd: num(top.attributes.reserve_in_usd), mint: token.mint })
    } catch {
      // Skip this token until the next tick.
    }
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
      if (hasSeenBuy(user, key) || seenLive(user, buy.wallet, buy.mint, buy.at)) continue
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
    await pollPriceAlerts()
    // Stream live prices for held tokens + price-alert tokens (up to 100).
    stream?.setTokens([...new Set([...[...held.values()].flatMap((m) => [...m.keys()]), ...watchedPriceAlertMints()])])
    // Stream trades on held tokens' pools and on the pools smart wallets trade (up to 100).
    if (tradeStream) {
      await refreshSmartPools()
      const heldMints = new Set([...held.values()].flatMap((m) => [...m.keys()]))
      const smartMints = new Set(smartTokensNow().map((t) => t.mint))
      for (const [pool, info] of poolInfo)
        if (!heldMints.has(info.mint) && !smartMints.has(info.mint)) poolInfo.delete(pool)
      tradeStream.setPools(poolInfo.keys())
    }
    const now = Date.now()
    if (isSummaryTime(now)) {
      for (const user of watchedUsers()) {
        await checkSummary(user, now).catch((error) => console.error('summary failed', user.slice(0, 6), error))
      }
    }
  } finally {
    running = false
  }
}

/** Followed-wallet buys polled every 30 s on their own (plan §06: 30–60 s), not behind the held-token checks. */
const FOLLOWED_MS = 30_000
let followedRunning = false
async function followedTick() {
  if (followedRunning) return
  followedRunning = true
  try {
    await checkFollowed()
  } catch (error) {
    console.error('followed check failed', error)
  } finally {
    followedRunning = false
  }
}

export function startAlertEngine() {
  // Live prices need a paid CoinGecko plan; on the demo key the 60 s poll does all the work.
  if (env.coingeckoHeader === 'x-cg-pro-api-key' && process.env.COINGECKO_STREAM !== 'off') {
    stream = new TokenStream(env.coingeckoKey, onTick)
    stream.start()
    startOhlcvStream(env.coingeckoKey)
    tradeStream = new TradeStream(env.coingeckoKey, onTrade)
    tradeStream.start()
    // Streams cost credits per message: pause them when the month is nearly used up, resume when there is room.
    const ohlcv = startOhlcvStream(env.coingeckoKey)
    let paused = false
    onCreditLevel((level) => {
      if (level === 'critical' && !paused) {
        paused = true
        stream?.stop()
        tradeStream?.stop()
        ohlcv.stop()
        console.log('CoinGecko credits nearly used up: live streams paused, 60 s polls continue')
      } else if (level !== 'critical' && paused) {
        paused = false
        stream?.start()
        tradeStream?.start()
        ohlcv.start()
        console.log('CoinGecko credits OK again: live streams resumed')
      }
    })
    console.log('Alerts: live trades (whale sells / buys, followed-wallet buys) from the CoinGecko WebSocket')
    console.log('Alerts: live prices from the CoinGecko WebSocket, 60 s poll as backup')
    console.log('Predict: live candles from the CoinGecko WebSocket')
  } else {
    console.log('Alerts: 60 s poll (CoinGecko WebSocket needs a paid plan)')
  }
  setInterval(() => void tick(), TICK_MS).unref()
  setInterval(() => void followedTick(), FOLLOWED_MS).unref()
  void tick()
  void followedTick()
}
