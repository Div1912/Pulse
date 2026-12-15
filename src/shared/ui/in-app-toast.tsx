import { useStore } from '@nanostores/react'
import * as Haptics from 'expo-haptics'
import { useRouter, type Href } from 'expo-router'
import {
  ArrowDownLeft,
  BellRing,
  CheckCircle2,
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
import { glass, Sheen } from '@/shared/ui/glass'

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

const TONE_META: Record<InAppTone, { bg: string; border: string; color: string; Icon: LucideIcon }> = {
  danger: { bg: colors.dangerBg, border: 'rgba(248,98,116,0.45)', color: colors.dangerFg, Icon: ShieldAlert },
  info: { bg: colors.cyanTint, border: 'rgba(56,189,248,0.40)', color: colors.cyan, Icon: BellRing },
  predict: { bg: colors.accentTint, border: 'rgba(97,238,129,0.45)', color: colors.accent, Icon: Swords },
  received: { bg: colors.accentTint, border: 'rgba(97,238,129,0.55)', color: colors.accent, Icon: ArrowDownLeft },
  success: { bg: colors.accentTint, border: 'rgba(97,238,129,0.45)', color: colors.accent, Icon: CheckCircle2 },
  warning: { bg: colors.riskyBg, border: 'rgba(245,158,11,0.42)', color: colors.riskyFg, Icon: Sparkles },
}

/** Shows a sleek Obsidian Liquid Glass slide-down notification pill at the top of the screen. */
export function showInAppNotification(input: Omit<InAppNotification, 'id'> & { id?: string }) {
  const id = input.id ?? `toast-${++seq}`
  const tone = input.tone ?? 'success'
  $banner.set({ ...input, id, tone })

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
  }, input.durationMs ?? 5200)
}

export function dismissInAppNotification() {
  if (dismissTimer) {
    clearTimeout(dismissTimer)
    dismissTimer = null
  }
  $banner.set(null)
}

/** Mounted once in root `_layout.tsx` so every screen gets sleek foreground push & transaction banners. */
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
        left: 14,
        position: 'absolute',
        right: 14,
        top: Math.max(insets.top, 10) + 6,
        zIndex: 9999,
      }}
    >
      <Pressable
        accessibilityLabel={`${banner.title}. ${banner.body}`}
        onPress={onPress}
        style={[
          {
            alignItems: 'center',
            backgroundColor: '#10141A',
            borderColor: meta.border,
            borderRadius: 20,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 11,
            overflow: 'hidden',
            paddingHorizontal: 13,
            paddingVertical: 12,
          },
          glass.shadow,
        ]}
      >
        <Sheen strength={0.22} />
        <View
          style={{
            alignItems: 'center',
            backgroundColor: meta.bg,
            borderColor: meta.border,
            borderRadius: 13,
            borderWidth: 1,
            height: 38,
            justifyContent: 'center',
            width: 38,
          }}
        >
          <Icon color={meta.color} size={18} strokeWidth={2.2} />
        </View>

        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, flex: 1, fontSize: 13.5 }]}>
              {banner.title}
            </Text>
            {banner.actionLabel ? (
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: meta.bg,
                  borderColor: meta.border,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: 3,
                  paddingHorizontal: 8,
                  paddingVertical: 2.5,
                }}
              >
                <Text style={{ color: meta.color, fontFamily: fonts.bold, fontSize: 10.5 }}>{banner.actionLabel}</Text>
                {banner.url ? <ExternalLink color={meta.color} size={10} /> : null}
              </View>
            ) : null}
          </View>
          <Text numberOfLines={2} style={[text.caption, { color: colors.textMuted, fontSize: 12, lineHeight: 16 }]}>
            {banner.body}
          </Text>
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
            backgroundColor: 'rgba(255,255,255,0.06)',
            borderRadius: 14,
            height: 28,
            justifyContent: 'center',
            width: 28,
          }}
        >
          <X color={colors.textMuted} size={14} />
        </Pressable>
      </Pressable>
    </Animated.View>
  )
}
