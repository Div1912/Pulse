import { Tabs } from 'expo-router'
import { View } from 'react-native'

import { AppDrawer } from '@/features/shell/ui/app-drawer'
import { useWidgetSync } from '@/features/widget/use-widget-sync'
import { BottomNav } from '@/shared/ui/bottom-nav'
import { colors } from '@/shared/tokens'

// Home · Markets · Trade · Portfolio · Alerts. Smart Money stays a route but is off the bar. Token, buy and sell screens live above this, as stack routes.
export default function TabsLayout() {
  // The home-screen widget mirrors today's profit, streak and alerts whenever the app has fresh data.
  useWidgetSync()
  return (
    <View style={{ backgroundColor: colors.bg, flex: 1 }}>
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
        tabBar={(props) => <BottomNav {...props} />}
      >
        <Tabs.Screen name="discover" />
        <Tabs.Screen name="markets" />
        <Tabs.Screen name="trade" />
        <Tabs.Screen name="portfolio" />
        <Tabs.Screen name="alerts" />
        <Tabs.Screen name="smart-money" options={{ href: null }} />
      </Tabs>
      <AppDrawer />
    </View>
  )
}
