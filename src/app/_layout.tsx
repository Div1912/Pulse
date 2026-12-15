import '../global.css'

import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium'
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold'
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold'
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif/400Regular'
import { useFonts } from 'expo-font'
import * as SplashScreen from 'expo-splash-screen'
import { Stack } from 'expo-router/stack'
import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { Uniwind } from 'uniwind'

import { useNotificationTap } from '@/features/alerts/notifications'
import { usePushTokenSync } from '@/features/alerts/use-push-sync'
import { useBoot } from '@/features/auth/use-boot'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { useWatchSync } from '@/features/watch/use-watch'
import { BRAND_SPLASH_MS, BrandSplash } from '@/shared/ui/brand-splash'
import { InAppNotificationHost } from '@/shared/ui/in-app-toast'
import { installGlobalPulseAlert, PulseAlertHost } from '@/shared/ui/pulse-alert'
import { colors } from '@/shared/tokens'

void SplashScreen.preventAutoHideAsync()
installGlobalPulseAlert()

// Pulse is dark-only in v1 (D-18).
Uniwind.setTheme('dark')

export default function Layout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    InstrumentSerif_400Regular,
  })

  // The native splash stays up until fonts are in, so text never flashes in a system font.
  if (!fontsLoaded) return null

  return (
    <AppProviders>
      <RootStack />
    </AppProviders>
  )
}

function RootStack() {
  const ready = useBoot(true)
  useNotificationTap()
  usePushTokenSync()
  useWatchSync()
  const [minDone, setMinDone] = useState(false)
  const [splashGone, setSplashGone] = useState(false)
  const onExited = useCallback(() => setSplashGone(true), [])

  // The native splash is hidden only once the animated brand splash is on screen (no double logo).
  const onShown = useCallback(() => void SplashScreen.hideAsync(), [])

  useEffect(() => {
    const timer = setTimeout(() => setMinDone(true), BRAND_SPLASH_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <View style={{ backgroundColor: colors.bg, flex: 1 }}>
      {ready ? (
        <Stack
          screenOptions={{
            animation: 'fade',
            contentStyle: { backgroundColor: colors.bg },
            gestureEnabled: true,
            headerShown: false,
          }}
        />
      ) : null}
      {splashGone ? null : <BrandSplash exiting={ready && minDone} onExited={onExited} onShown={onShown} />}
      <InAppNotificationHost />
      <PulseAlertHost />
    </View>
  )
}
