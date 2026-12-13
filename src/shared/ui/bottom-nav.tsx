import { BlurView } from 'expo-blur'
import * as Haptics from 'expo-haptics'
import { ArrowLeftRight, Bell, ChartLine, House, Users, Wallet, type LucideIcon } from 'lucide-react-native'
import type { Tabs } from 'expo-router'
import type { ComponentProps } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AppPressable } from '@/shared/ui/pressable'
import { colors, fonts, TAB_BAR_HEIGHT } from '@/shared/tokens'

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

/** Tab labels. A route not listed here stays off the bar. */
const TABS: Record<string, { icon: LucideIcon; label: string }> = {
  alerts: { icon: Bell, label: 'Alerts' },
  discover: { icon: House, label: 'Home' },
  markets: { icon: ChartLine, label: 'Markets' },
  portfolio: { icon: Wallet, label: 'Portfolio' },
  'smart-money': { icon: Users, label: 'Smart Money' },
  trade: { icon: ArrowLeftRight, label: 'Trade' },
}

/** Floating rounded bar over the content. The current tab sits in a soft pill. */
export function BottomNav({ emitter, navigateToTab, state }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: insets.bottom + 8 }]}>
      <BlurView intensity={40} style={styles.bar} tint="dark">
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
      </BlurView>
    </View>
  )
}

const BAR_HEIGHT = TAB_BAR_HEIGHT - 12

const styles = StyleSheet.create({
  bar: {
    backgroundColor: 'rgba(28,28,30,0.78)',
    borderColor: colors.hairline,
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
  itemActive: { backgroundColor: colors.surface3 },
  itemWrap: { flex: 1 },
  label: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
  wrap: { bottom: 0, left: 0, paddingHorizontal: 16, position: 'absolute', right: 0 },
})
