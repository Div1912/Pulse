import { useRouter, type Href } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Text, View, type StyleProp, type ViewStyle } from 'react-native'

import { colors, fonts, radius } from '@/shared/tokens'
import { glass, Sheen } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'

/** A big rounded frosted card that groups rows across Home, Markets and Portfolio. */
export function GroupCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        {
          backgroundColor: glass.fillCard,
          borderColor: glass.edgeSubtle,
          borderRadius: radius.group,
          borderWidth: 1,
          overflow: 'hidden',
          padding: 16,
        },
        glass.shadow,
        style,
      ]}
    >
      <Sheen strength={0.14} />
      {children}
    </View>
  )
}

/** Bold section display title with chevron navigation affordance. */
export function SectionHeading({ href, title }: { href?: Href; title: string }) {
  const router = useRouter()
  const heading = (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 38 }}>
      <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 21, letterSpacing: -0.4, lineHeight: 26 }}>
        {title}
      </Text>
      {href ? <ChevronRight color={colors.text} size={20} strokeWidth={2} /> : null}
    </View>
  )
  if (!href) return heading
  return (
    <AppPressable accessibilityLabel={`Open ${title}`} onPress={() => router.push(href)}>
      {heading}
    </AppPressable>
  )
}
