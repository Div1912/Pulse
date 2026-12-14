import {
  addNotificationResponseReceivedListener,
  setNotificationCategoryAsync,
  setNotificationHandler,
} from 'expo-notifications'
import { useRouter } from 'expo-router'
import { useEffect } from 'react'

import { ROUTES } from '@/shared/routes'

// Show alerts as banners even while the app is open.
setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
})

const SELL_HALF = 'sell_half'
const SELL_ALL = 'sell_all'
const BUY_20 = 'buy_20'

/** Tapping an alert opens that token; its Sell half / Sell all buttons open the sell screen with that share. */
export function useNotificationTap() {
  const router = useRouter()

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

    const subscription = addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as
        { mint?: unknown; route?: unknown; screen?: unknown; symbol?: unknown } | undefined
      // The morning summary has no token: it opens the portfolio.
      if (data?.screen === 'portfolio') return router.push(ROUTES.portfolio)
      if (data?.screen === 'lens_history' || data?.route === '/lens/history') return router.push(ROUTES.lensHistory)
      if (typeof data?.mint !== 'string') return
      const symbol = typeof data.symbol === 'string' ? data.symbol : ''
      const action = response.actionIdentifier
      if (action === SELL_HALF) router.push(ROUTES.sell(data.mint, symbol, 50))
      else if (action === BUY_20) router.push(ROUTES.review(data.mint, symbol, 20))
      else if (action === SELL_ALL) router.push(ROUTES.sell(data.mint, symbol, 100))
      else router.push(ROUTES.token(data.mint))
    })
    return () => subscription.remove()
  }, [router])
}
