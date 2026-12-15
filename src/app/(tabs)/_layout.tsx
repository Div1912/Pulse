import { useStore } from '@nanostores/react'
import { BlurTargetView } from 'expo-blur'
import * as Haptics from 'expo-haptics'
import { Redirect, Tabs } from 'expo-router'
import { atom } from 'nanostores'
import { memo, useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react'
import { View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import { runOnJS } from 'react-native-reanimated'

import { needsUsername } from '@/features/auth/next-step'
import { $session } from '@/features/auth/session-store'
import { $drawerOpen, openDrawer } from '@/features/shell/drawer-store'
import { AppDrawer } from '@/features/shell/ui/app-drawer'
import { useWidgetSync } from '@/features/widget/use-widget-sync'
import { ROUTES } from '@/shared/routes'
import { colors } from '@/shared/tokens'
import { BottomNav, type BottomTabBarProps } from '@/shared/ui/bottom-nav'

const TAB_ORDER = ['discover', 'markets', 'trade', 'versus', 'portfolio'] as const
const $tabBarProps = atom<BottomTabBarProps | null>(null)

function TabBarBridge({ props }: { props: BottomTabBarProps }) {
  useEffect(() => {
    $tabBarProps.set(props)
  }, [props, props.state.index, props.state.routes.length])
  return null
}

const BottomNavOverlay = memo(function BottomNavOverlay({
  blurTarget,
}: {
  blurTarget: RefObject<ComponentRef<typeof View> | null> | null
}) {
  const props = useStore($tabBarProps)
  if (!props) return null
  return <BottomNav {...props} blurTarget={blurTarget} />
})

// Home · Markets · Trade · Versus · Portfolio. Alerts stays reachable via the header bell & drawer; Smart Money off the bar.
export default function TabsLayout() {
  useWidgetSync()
  const session = useStore($session)
  const drawerOpen = useStore($drawerOpen)
  const rawRef = useRef<ComponentRef<typeof View>>(null)
  const [blurTarget, setBlurTarget] = useState<RefObject<ComponentRef<typeof View> | null> | null>(null)

  const onTabSwipe = useCallback((dx: number, dy: number, vx: number) => {
    const props = $tabBarProps.get()
    if (!props) return
    // Require predominantly horizontal motion so vertical scroll never switches tabs.
    if (Math.abs(dx) < Math.abs(dy) * 1.15) return
    const routes = props.state.routes
    const activeName = routes[props.state.index]?.name ?? ''
    const cur = TAB_ORDER.indexOf(activeName as (typeof TAB_ORDER)[number])
    if (cur === -1) return

    const forward = dx < -54 || vx < -540
    const backward = dx > 54 || vx > 540
    if (!forward && !backward) return

    if (forward && cur < TAB_ORDER.length - 1) {
      const nextRoute = routes.find((r) => r.name === TAB_ORDER[cur + 1])
      if (nextRoute) {
        void Haptics.selectionAsync()
        props.navigateToTab(nextRoute.key)
      }
      return
    }

    if (backward) {
      if (cur > 0) {
        const prevRoute = routes.find((r) => r.name === TAB_ORDER[cur - 1])
        if (prevRoute) {
          void Haptics.selectionAsync()
          props.navigateToTab(prevRoute.key)
        }
      } else {
        // Pulling past the left edge of Home opens the Profile sidebar.
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        openDrawer()
      }
    }
  }, [])

  const tabSwipe = usePanGesture({
    activeOffsetX: [-28, 28],
    enabled: !drawerOpen,
    failOffsetY: [-8, 8],
    onDeactivate: (event) => {
      'worklet'
      if (event.canceled) return
      runOnJS(onTabSwipe)(event.translationX, event.translationY, event.velocityX)
    },
  })

  // The username is required: an account without one cannot get past onboarding.
  if (needsUsername(session)) return <Redirect href={ROUTES.username} />

  return (
    <View style={{ backgroundColor: colors.bg, flex: 1 }}>
      <GestureDetector gesture={tabSwipe}>
        <BlurTargetView
          onLayout={() => {
            const node = rawRef.current
            if (node) setBlurTarget((prev) => prev ?? { current: node })
          }}
          ref={rawRef}
          style={{ flex: 1 }}
        >
          <Tabs
            screenOptions={{
              animation: 'none',
              headerShown: false,
              lazy: false,
              sceneStyle: { backgroundColor: colors.bg },
            }}
            tabBar={(props) => <TabBarBridge props={props} />}
          >
            <Tabs.Screen name="discover" />
            <Tabs.Screen name="markets" />
            <Tabs.Screen name="trade" />
            <Tabs.Screen name="versus" />
            <Tabs.Screen name="portfolio" />
            <Tabs.Screen name="alerts" options={{ href: null }} />
            <Tabs.Screen name="smart-money" options={{ href: null }} />
          </Tabs>
        </BlurTargetView>
      </GestureDetector>
      <BottomNavOverlay blurTarget={blurTarget} />
      <AppDrawer blurTarget={blurTarget} />
    </View>
  )
}
