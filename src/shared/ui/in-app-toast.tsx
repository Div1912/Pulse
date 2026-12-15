import { useStore } from '@nanostores/react'
import * as Haptics from 'expo-haptics'
import { useRouter, type Href } from 'expo-router'
import {
  ArrowDownLeft,
  BellRing,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
  type LucideIcon,
} from 'lucide-react-native'
import { atom } from 'nanostores'
import { useEffect } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, fonts, radius, text } from '@/shared/tokens'
import { glass } from '@/shared/ui/glass'

export type InAppTone = 'success' | 'info' | 'warning' | 'danger' | 'received' | 'predict'

export interface InAppNotification {
  actionLabel?: string
  body: string
  durationMs?: number
  id: string
  route?: Href
  title: string
  tone?: InAppTone
  url?: string
}

const $banner = atom<InAppNotification | null>(null)
let dismissTimer: ReturnType<typeof setTimeout> | null = null
let seq = 0

const TONE_META: Record<InAppTone, { bg: string; color: string; Icon: LucideIcon }> = {
  danger: { bg: colors.dangerBg, color: colors.dangerFg, Icon: ShieldAlert },
  info: { bg: 'rgba(255,255,255,0.08)', color: colors.text, Icon: BellRing },
  predict: { bg: colors.accentTint, color: colors.up, Icon: Swords },
  received: { bg: colors.accentTint, color: colors.up, Icon: ArrowDownLeft },
  success: { bg: colors.accentTint, color: colors.up, Icon: CheckCircle2 },
  warning: { bg: colors.riskyBg, color: colors.riskyFg, Icon: Sparkles },
}

/** Strips em dashes so every notification reads in clean, natural prose. */
export function cleanNotificationText(raw: string): string {
  return raw
    .replace(/\s+[—–]\s+/g, '. ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Shows a full-width, OS-grade top notification banner with expanded multi-line detail. */
export function showInAppNotification(input: Omit<InAppNotification, 'id'> & { id?: string }) {
  const id = input.id ?? `toast-${++seq}`
  const tone = input.tone ?? 'success'
  $banner.set({
    ...input,
    body: cleanNotificationText(input.body),
    id,
    title: cleanNotificationText(input.title),
    tone,
  })

  if (tone === 'danger') {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined)
  } else if (tone === 'warning') {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined)
  } else {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
  }

  if (dismissTimer) clearTimeout(dismissTimer)
  dismissTimer = setTimeout(() => {
    if ($banner.get()?.id === id) $banner.set(null)
  }, input.durationMs ?? 6000)
}

export function dismissInAppNotification() {
  if (dismissTimer) {
    clearTimeout(dismissTimer)
    dismissTimer = null
  }
  $banner.set(null)
}

/** Mounted once in root `_layout.tsx` so every screen gets rich OS-style foreground banners. */
export function InAppNotificationHost() {
  const banner = useStore($banner)
  const insets = useSafeAreaInsets()
  const router = useRouter()

  useEffect(() => {
    return () => {
      if (dismissTimer) clearTimeout(dismissTimer)
    }
  }, [])

  if (!banner) return null
  const meta = TONE_META[banner.tone ?? 'success']
  const Icon = meta.Icon

  function onPress() {
    if (!banner) return
    const targetUrl = banner.url
    const targetRoute = banner.route
    dismissInAppNotification()
    if (targetUrl) {
      void Linking.openURL(targetUrl)
    } else if (targetRoute) {
      router.push(targetRoute)
    }
  }

  return (
    <Animated.View
      entering={FadeInUp.duration(240)}
      exiting={FadeOutUp.duration(180)}
      pointerEvents="box-none"
      style={{
        left: 12,
        position: 'absolute',
        right: 12,
        top: Math.max(insets.top, 10) + 6,
        zIndex: 9999,
      }}
    >
      <Pressable
        accessibilityLabel={`${banner.title}. ${banner.body}`}
        onPress={onPress}
        style={[
          {
            backgroundColor: '#12151C',
            borderColor: 'rgba(255,255,255,0.14)',
            borderRadius: 20,
            borderWidth: 1,
            gap: 8,
            paddingHorizontal: 15,
            paddingVertical: 13,
          },
          glass.shadow,
        ]}
      >
        {/* Top OS-style header: app identity + dismiss */}
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: meta.bg,
                borderRadius: radius.pill,
                height: 24,
                justifyContent: 'center',
                width: 24,
              }}
            >
              <Icon color={meta.color} size={13} strokeWidth={2.2} />
            </View>
            <Text style={[text.micro, { color: colors.textMuted, fontFamily: fonts.semibold }]}>Pulse</Text>
            <Text style={[text.micro, { color: colors.textFaint }]}>now</Text>
          </View>

          <Pressable
            accessibilityLabel="Dismiss notification"
            hitSlop={10}
            onPress={(e) => {
              e.stopPropagation()
              dismissInAppNotification()
            }}
            style={{
              alignItems: 'center',
              borderRadius: 12,
              height: 24,
              justifyContent: 'center',
              width: 24,
            }}
          >
            <X color={colors.textFaint} size={15} />
          </Pressable>
        </View>

        {/* Full-width title & multi-line expanded message */}
        <View style={{ gap: 3 }}>
          <Text numberOfLines={2} style={[text.bodyStrong, { color: colors.text, fontSize: 14.5, lineHeight: 19 }]}>
            {banner.title}
          </Text>
          <Text numberOfLines={4} style={[text.caption, { color: colors.textMuted, fontSize: 13, lineHeight: 18.5 }]}>
            {banner.body}
          </Text>
        </View>

        {banner.actionLabel ? (
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, paddingTop: 2 }}>
            <Text style={[text.micro, { color: meta.color, fontFamily: fonts.semibold }]}>{banner.actionLabel}</Text>
            {banner.url ? <ExternalLink color={meta.color} size={11} /> : <ChevronRight color={meta.color} size={12} />}
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  )
}
