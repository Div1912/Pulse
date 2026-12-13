import { useRouter, type Href } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Text, View, type StyleProp, type ViewStyle } from 'react-native'

import { colors, fonts, radius } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

/** A big rounded card that groups rows (the container style used across Home, Markets and Portfolio). */
export function GroupCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        {
          backgroundColor: 'rgba(28,28,30,0.82)',
          borderColor: colors.hairline,
          borderRadius: radius.group,
          borderWidth: 1,
          overflow: 'hidden',
          padding: 16,
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}

/** A bold section title, with a `>` that opens a screen when `href` is given. */
export function SectionHeading({ href, title }: { href?: Href; title: string }) {
  const router = useRouter()
  const heading = (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 40 }}>
      <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 18, lineHeight: 23 }}>{title}</Text>
      {href ? <ChevronRight color={colors.textMuted} size={22} /> : null}
    </View>
  )
  if (!href) return heading
  return (
    <AppPressable accessibilityLabel={`Open ${title}`} onPress={() => router.push(href)}>
      {heading}
    </AppPressable>
  )
}
