import { useQueryClient } from '@tanstack/react-query'
import {
  addNotificationReceivedListener,
  addNotificationResponseReceivedListener,
  scheduleNotificationAsync,
  setNotificationCategoryAsync,
  setNotificationHandler,
} from 'expo-notifications'
import { useRouter, type Href } from 'expo-router'
import { useEffect } from 'react'

import { $session } from '@/features/auth/session-store'
import { dismissWatchNotification } from '@/features/watch/lock-screen-watch'
import { stopWatch } from '@/features/watch/watch-api'
import { ROUTES } from '@/shared/routes'
import { cleanNotificationText, showInAppNotification, type InAppTone } from '@/shared/ui/in-app-toast'

// Show alerts as banners even while the app is open.
setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({ shouldPlaySound: true, shouldSetBadge: true, shouldShowBanner: true, shouldShowList: true }),
})

const SELL_HALF = 'sell_half'
const SELL_ALL = 'sell_all'
const BUY_20 = 'buy_20'
const WATCH_OPEN = 'watch_open'
const WATCH_STOP = 'watch_stop'

const seenTxNotifs = new Set<string>()

export type NotificationScreen = 'portfolio' | 'perps' | 'history' | 'predict' | 'versus'

function routeForScreen(screen?: unknown): Href | undefined {
  if (screen === 'portfolio') return ROUTES.portfolio
  if (screen === 'perps') return ROUTES.perps
  if (screen === 'history') return ROUTES.history
  if (screen === 'predict') return ROUTES.predictHub
  if (screen === 'versus') return ROUTES.versus
  if (screen === 'lens_history') return ROUTES.lensHistory
  return undefined
}

/**
 * Fires BOTH a sleek in-app Liquid Glass top banner AND an Android OS notification banner when a transaction
 * completes (swap, send, perp, Versus pair, Pulse Exclusive stake/claim/faucet), and deduplicates matching FCM pushes.
 */
export function notifyLocalTransaction(args: {
  actionLabel?: string
  body: string
  cluster?: 'mainnet' | 'devnet'
  id?: string | null
  mint?: string
  screen: NotificationScreen
  symbol?: string
  title: string
  tone?: InAppTone
  url?: string
}) {
  const key = args.id ?? `${args.title}:${args.body}`
  if (seenTxNotifs.has(key)) return
  seenTxNotifs.add(key)
  if (seenTxNotifs.size > 100) {
    const oldest = seenTxNotifs.values().next().value
    if (oldest) seenTxNotifs.delete(oldest)
  }

  const cleanTitle = cleanNotificationText(args.title)
  const cleanBody = cleanNotificationText(args.body)

  const inferredTone: InAppTone =
    args.tone ?? (args.screen === 'predict' ? 'predict' : /^received/i.test(cleanTitle) ? 'received' : 'success')

  showInAppNotification({
    actionLabel: args.actionLabel ?? (args.url ? 'View on Solscan' : 'View details'),
    body: cleanBody,
    id: key,
    route: args.url ? undefined : routeForScreen(args.screen),
    title: cleanTitle,
    tone: inferredTone,
    url: args.url,
  })

  void scheduleNotificationAsync({
    content: {
      body: cleanBody,
      data: {
        ...(args.cluster ? { cluster: args.cluster } : {}),
        ...(args.mint ? { mint: args.mint } : {}),
        screen: args.screen,
        ...(args.symbol ? { symbol: args.symbol } : {}),
        ...(args.id ? { txSig: args.id } : {}),
        type: 'transaction',
      },
      sound: true,
      title: cleanTitle,
    },
    trigger: { channelId: 'alerts' },
  }).catch(() => undefined)
}

/** Tapping an alert opens its destination; foreground pushes also pop the in-app banner and refresh queries. */
export function useNotificationTap() {
  const router = useRouter()
  const queryClient = useQueryClient()

  useEffect(() => {
    // Android needs the app in front to sign, so both buttons open the app (PRODUCT §8.3).
    void setNotificationCategoryAsync('held_drop', [
      { buttonTitle: 'Sell half', identifier: SELL_HALF, options: { opensAppToForeground: true } },
      { buttonTitle: 'Sell all', identifier: SELL_ALL, options: { opensAppToForeground: true } },
    ]).catch(() => undefined)

    // Followed-wallet buys: Buy $20 opens the receipt, with the late meter, ready to sign.
    void setNotificationCategoryAsync('followed_buy', [
      { buttonTitle: 'Buy $20', identifier: BUY_20, options: { opensAppToForeground: true } },
    ]).catch(() => undefined)

    // Trade Watch ongoing notification: review/close the position or stop this monitoring window.
    void setNotificationCategoryAsync('trade_watch', [
      { buttonTitle: 'Review / Close', identifier: WATCH_OPEN, options: { opensAppToForeground: true } },
      { buttonTitle: 'Stop watch', identifier: WATCH_STOP, options: { opensAppToForeground: true } },
    ]).catch(() => undefined)

    // Handle every incoming foreground FCM push: show sleek in-app top banner + refresh History/Alerts/Portfolio,
    // and re-present data-only pushes on the `alerts` channel so the Android shade always updates too.
    const received = addNotificationReceivedListener((notification) => {
      const { content, trigger } = notification.request
      if (!trigger || !('type' in trigger) || trigger.type !== 'push') return
      const payload = content.data as { mint?: unknown; screen?: unknown; txSig?: unknown; type?: unknown } | undefined
      const txSig = typeof payload?.txSig === 'string' ? payload.txSig : null
      const alreadyShown = txSig !== null && seenTxNotifs.has(txSig)
      const isWatch = payload?.type === 'trade_watch'

      // Refresh live wallet/alerts/history data immediately whenever a push lands.
      void queryClient.invalidateQueries({ queryKey: ['alerts'] })
      if (payload?.type === 'transaction') {
        void queryClient.invalidateQueries({ queryKey: ['history'] })
        void queryClient.invalidateQueries({ queryKey: ['portfolio'] })
        void queryClient.invalidateQueries({ queryKey: ['pulse-balance'] })
        void queryClient.invalidateQueries({ queryKey: ['pulse-positions'] })
      }

      if (!alreadyShown && !isWatch && content.title) {
        if (txSig) seenTxNotifs.add(txSig)
        const targetRoute =
          routeForScreen(payload?.screen) ??
          (typeof payload?.mint === 'string' && payload.mint.length > 20 ? ROUTES.token(payload.mint) : ROUTES.alerts)
        const tone: InAppTone = /^received/i.test(content.title)
          ? 'received'
          : payload?.screen === 'predict'
            ? 'predict'
            : /drop|pull|failed|loss/i.test(content.title)
              ? 'danger'
              : 'info'
        showInAppNotification({
          actionLabel: 'Open',
          body: content.body ?? 'Tap to view details',
          id: txSig ?? undefined,
          route: targetRoute,
          title: content.title,
          tone,
        })
      }

      if (trigger.remoteMessage?.notification != null) return
      if (alreadyShown) return
      void scheduleNotificationAsync({
        content: {
          body: content.body ?? undefined,
          categoryIdentifier: isWatch ? 'trade_watch' : (content.categoryIdentifier ?? undefined),
          data: content.data,
          sound: !isWatch,
          title: content.title ?? undefined,
        },
        trigger: { channelId: isWatch ? 'trade_watch' : 'alerts' },
      }).catch(() => undefined)
    })

    const subscription = addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as
        | { mint?: unknown; route?: unknown; screen?: unknown; symbol?: unknown; type?: unknown; watchId?: unknown }
        | undefined
      const action = response.actionIdentifier

      if (action === WATCH_STOP && typeof data?.watchId === 'string') {
        const token = $session.get()?.token
        void dismissWatchNotification(data.watchId)
        if (token) {
          void stopWatch(token, data.watchId)
            .then(() => queryClient.invalidateQueries({ queryKey: ['watch'] }))
            .catch(() => undefined)
        }
        return
      }

      if (data?.type === 'trade_watch' || action === WATCH_OPEN) {
        if (typeof data?.route === 'string' && data.route.startsWith('/')) return router.push(data.route as Href)
        if (data?.screen === 'perps') return router.push(ROUTES.perps)
        if (data?.screen === 'perp' && typeof data.symbol === 'string') return router.push(ROUTES.perp(data.symbol))
        if (data?.screen === 'lens_history') return router.push(ROUTES.lensHistory)
        if (data?.screen === 'portfolio') return router.push(ROUTES.portfolio)
        if (typeof data?.mint === 'string') return router.push(ROUTES.token(data.mint))
        return router.push(ROUTES.watch)
      }

      // Direct screen routing for transactions, settlements, incoming funds, and summaries.
      const direct = routeForScreen(data?.screen)
      if (direct) return router.push(direct)
      if (data?.route === '/lens/history') return router.push(ROUTES.lensHistory)
      if (typeof data?.mint !== 'string') return
      const symbol = typeof data.symbol === 'string' ? data.symbol : ''
      if (action === SELL_HALF) router.push(ROUTES.sell(data.mint, symbol, 50))
      else if (action === BUY_20) router.push(ROUTES.review(data.mint, symbol, 20))
      else if (action === SELL_ALL) router.push(ROUTES.sell(data.mint, symbol, 100))
      else router.push(ROUTES.token(data.mint))
    })
    return () => {
      received.remove()
      subscription.remove()
    }
  }, [queryClient, router])
}
