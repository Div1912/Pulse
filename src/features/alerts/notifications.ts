import { addNotificationResponseReceivedListener, setNotificationHandler } from 'expo-notifications'
import { useRouter } from 'expo-router'
import { useEffect } from 'react'

import { ROUTES } from '@/shared/routes'

// Show alerts as banners even while the app is open.
setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
})

/** Tapping an alert notification opens that token. */
export function useNotificationTap() {
  const router = useRouter()
  useEffect(() => {
    const subscription = addNotificationResponseReceivedListener((response) => {
      const mint = (response.notification.request.content.data as { mint?: unknown } | undefined)?.mint
      if (typeof mint === 'string') router.push(ROUTES.token(mint))
    })
    return () => subscription.remove()
  }, [router])
}
