import { BlurView } from 'expo-blur'
import * as Haptics from 'expo-haptics'
import { ArrowLeftRight, Bell, ChartLine, House, Wallet, type LucideIcon } from 'lucide-react-native'
import type { Tabs } from 'expo-router'
import type { ComponentProps } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { GLASS_EDGE, GlassFill } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { colors, fonts, TAB_BAR_HEIGHT } from '@/shared/tokens'

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

/** Tab labels. A route not listed here stays off the bar. */
const TABS: Record<string, { icon: LucideIcon; label: string }> = {
  alerts: { icon: Bell, label: 'Alerts' },
  discover: { icon: House, label: 'Home' },
  markets: { icon: ChartLine, label: 'Markets' },
  portfolio: { icon: Wallet, label: 'Portfolio' },
  trade: { icon: ArrowLeftRight, label: 'Trade' },
}

/** Floating rounded bar over the content. The current tab sits in a soft pill. */
export function BottomNav({ emitter, navigateToTab, state }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: insets.bottom + 8 }]}>
      <Bar>
        <GlassFill strength={0.18} />
        {state.routes.map((route, index) => {
          const tab = TABS[route.name]
          if (!tab) return null
          const focused = state.index === index
          const Icon = tab.icon
          const color = focused ? colors.text : colors.textFaint

          return (
            <AppPressable
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: focused }}
              haptic={false}
              key={route.key}
              onPress={() => {
                const event = emitter.emit({ canPreventDefault: true, target: route.key, type: 'tabPress' })
                if (!focused && !event.defaultPrevented) {
                  void Haptics.selectionAsync()
                  navigateToTab(route.key)
                }
              }}
              style={[styles.item, focused ? styles.itemActive : null]}
              wrapperStyle={styles.itemWrap}
            >
              <Icon color={color} size={22} strokeWidth={focused ? 2.2 : 1.8} />
              <Text style={[styles.label, { color }]}>{tab.label}</Text>
            </AppPressable>
          )
        })}
      </Bar>
    </View>
  )
}

/** Frosted on iOS; on Android a plain translucent bar (the Android blur view paints dark patches). */
function Bar({ children }: { children: React.ReactNode }) {
  return Platform.OS === 'ios' ? (
    <BlurView intensity={45} style={styles.bar} tint="dark">
      {children}
    </BlurView>
  ) : (
    <View style={[styles.bar, { backgroundColor: 'rgba(30,30,34,0.86)' }]}>{children}</View>
  )
}

const BAR_HEIGHT = TAB_BAR_HEIGHT - 12

const styles = StyleSheet.create({
  bar: {
    backgroundColor: 'rgba(30,30,34,0.6)',
    borderColor: GLASS_EDGE,
    borderRadius: 32,
    borderWidth: 1,
    flexDirection: 'row',
    height: BAR_HEIGHT,
    overflow: 'hidden',
    padding: 4,
  },
  item: {
    alignItems: 'center',
    borderRadius: 28,
    gap: 3,
    height: BAR_HEIGHT - 10,
    justifyContent: 'center',
  },
  itemActive: { backgroundColor: 'rgba(255,255,255,0.13)', borderColor: 'rgba(255,255,255,0.2)', borderWidth: 1 },
  itemWrap: { flex: 1 },
  label: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
  wrap: { bottom: 0, left: 0, paddingHorizontal: 16, position: 'absolute', right: 0 },
})
