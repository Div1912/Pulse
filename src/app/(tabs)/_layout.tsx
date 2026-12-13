import { Tabs } from 'expo-router'

import { BottomNav } from '@/shared/ui/bottom-nav'
import { colors } from '@/shared/tokens'

// Discover · Smart Money · Portfolio · Alerts (D-22). Token, buy and sell screens live above this, as stack routes.
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
      tabBar={(props) => <BottomNav {...props} />}
    >
      <Tabs.Screen name="discover" />
      <Tabs.Screen name="smart-money" />
      <Tabs.Screen name="portfolio" />
      <Tabs.Screen name="alerts" />
    </Tabs>
  )
}
