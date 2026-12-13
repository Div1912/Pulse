import { BlurView } from 'expo-blur'
import * as Haptics from 'expo-haptics'
import { Bell, ChartPie, Compass, Users, type LucideIcon } from 'lucide-react-native'
import type { Tabs } from 'expo-router'
import type { ComponentProps } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AppPressable } from '@/shared/ui/pressable'
import { colors, fonts, TAB_BAR_HEIGHT } from '@/shared/tokens'

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

const TABS: Record<string, { icon: LucideIcon; label: string }> = {
  alerts: { icon: Bell, label: 'Alerts' },
  discover: { icon: Compass, label: 'Discover' },
  portfolio: { icon: ChartPie, label: 'Portfolio' },
  'smart-money': { icon: Users, label: 'Smart Money' },
}

/** Frosted bottom nav: Discover · Smart Money · Portfolio · Alerts. Outline icons; active = accent. */
export function BottomNav({ navigation, state }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <BlurView
        intensity={40}
        style={[styles.bar, { height: TAB_BAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]}
        tint="dark"
      >
        {state.routes.map((route, index) => {
          const tab = TABS[route.name]
          if (!tab) return null
          const focused = state.index === index
          const Icon = tab.icon
          const color = focused ? colors.accent : colors.textFaint

          return (
            <AppPressable
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: focused }}
              haptic={false}
              key={route.key}
              onPress={() => {
                const event = navigation.emit({ canPreventDefault: true, target: route.key, type: 'tabPress' })
                if (!focused && !event.defaultPrevented) {
                  void Haptics.selectionAsync()
                  navigation.navigate(route.name, route.params)
                }
              }}
              style={styles.item}
              wrapperStyle={styles.itemWrap}
            >
              <Icon color={color} size={24} strokeWidth={focused ? 2.2 : 1.8} />
              <Text style={[styles.label, { color }]}>{tab.label}</Text>
            </AppPressable>
          )
        })}
      </BlurView>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: 'rgba(19,19,20,0.72)',
    borderTopColor: colors.hairline,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  item: { alignItems: 'center', gap: 4, justifyContent: 'center', minHeight: TAB_BAR_HEIGHT },
  itemWrap: { flex: 1 },
  label: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
  wrap: { bottom: 0, left: 0, position: 'absolute', right: 0 },
})
