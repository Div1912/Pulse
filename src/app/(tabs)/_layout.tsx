import { BlurTargetView } from 'expo-blur'
import { Tabs } from 'expo-router'
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react'
import { View } from 'react-native'

import { AppDrawer } from '@/features/shell/ui/app-drawer'
import { useWidgetSync } from '@/features/widget/use-widget-sync'
import { colors } from '@/shared/tokens'
import { BottomNav, type BottomTabBarProps } from '@/shared/ui/bottom-nav'

function TabBarBridge({
  onProps,
  props,
}: {
  onProps: (next: BottomTabBarProps) => void
  props: BottomTabBarProps
}) {
  useEffect(() => {
    onProps(props)
  }, [onProps, props, props.state.index, props.state.routes.length])
  return null
}

// Home · Markets · Trade · Portfolio · Alerts. Smart Money stays a route but is off the bar.
export default function TabsLayout() {
  useWidgetSync()
  const rawRef = useRef<ComponentRef<typeof View>>(null)
  const [blurTarget, setBlurTarget] = useState<RefObject<ComponentRef<typeof View> | null> | null>(null)
  const [tabBarProps, setTabBarProps] = useState<BottomTabBarProps | null>(null)

  return (
    <View style={{ backgroundColor: colors.bg, flex: 1 }}>
      <BlurTargetView
        onLayout={() => {
          const node = rawRef.current
          if (node) setBlurTarget((prev) => prev ?? { current: node })
        }}
        ref={rawRef}
        style={{ flex: 1 }}
      >
        <Tabs
          screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
          tabBar={(props) => <TabBarBridge onProps={setTabBarProps} props={props} />}
        >
          <Tabs.Screen name="discover" />
          <Tabs.Screen name="markets" />
          <Tabs.Screen name="trade" />
          <Tabs.Screen name="portfolio" />
          <Tabs.Screen name="alerts" />
          <Tabs.Screen name="smart-money" options={{ href: null }} />
        </Tabs>
      </BlurTargetView>
      {tabBarProps ? <BottomNav {...tabBarProps} blurTarget={blurTarget} /> : null}
      <AppDrawer />
    </View>
  )
}
