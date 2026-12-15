import { X } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'

import { useKeyboardAvoidance } from '@/shared/hooks/use-keyboard-height'
import { colors, fonts, text } from '@/shared/tokens'
import { glass, GlassFill, hasNativeLiquidGlass, Sheen } from '@/shared/ui/glass'
import { GlassIconButton } from '@/shared/ui/glass-button'

export type GlassModalTone = 'default' | 'accent' | 'danger'

const TONE_GLOW: Record<GlassModalTone, { color: string; opacity: string }> = {
  accent: { color: colors.accent, opacity: '0.14' },
  danger: { color: colors.down, opacity: '0.16' },
  default: { color: colors.accent, opacity: '0.09' },
}

/**
 * Reusable obsidian Liquid Glass modal / bottom sheet used for every popup across Pulse.
 * - Top grab handle on bottom sheets, subtle ambient radial glow, crisp 1px edge and top sheen.
 * - Optional `eyebrow`, `title`, `subtitle`, and `showClose` header chrome for uniform popups.
 * - Smoothly lifts above the soft keyboard and clamps height so focused inputs remain visible.
 */
export function GlassModal({
  animationType = 'slide',
  avoidKeyboard = true,
  children,
  eyebrow,
  onClose,
  placement = 'bottom',
  showClose = false,
  style,
  subtitle,
  title,
  tone = 'default',
  visible,
}: {
  animationType?: 'fade' | 'slide' | 'none'
  avoidKeyboard?: boolean
  children: ReactNode
  eyebrow?: string
  onClose: () => void
  placement?: 'bottom' | 'center'
  showClose?: boolean
  style?: StyleProp<ViewStyle>
  subtitle?: string
  title?: string
  tone?: GlassModalTone
  visible: boolean
}) {
  const insets = useSafeAreaInsets()
  const nativeLiquid = hasNativeLiquidGlass()
  const glow = TONE_GLOW[tone]
  const hasHeader = Boolean(eyebrow || title || subtitle || showClose)
  const { animatedPaddingStyle, keyboardHeight, windowHeight } = useKeyboardAvoidance({
    active: visible && avoidKeyboard,
    extraGap: placement === 'center' ? 12 : 0,
    inModal: true,
  })
  const maxCardHeight = Math.max(240, windowHeight - keyboardHeight - insets.top - (placement === 'center' ? 32 : 14))

  return (
    <Modal animationType={animationType} onRequestClose={onClose} statusBarTranslucent transparent visible={visible}>
      <Animated.View style={[{ flex: 1 }, animatedPaddingStyle]}>
        <Pressable
          accessibilityLabel="Close"
          onPress={onClose}
          style={{
            alignItems: placement === 'center' ? 'center' : undefined,
            backgroundColor: 'rgba(4,5,8,0.74)',
            flex: 1,
            justifyContent: placement === 'center' ? 'center' : 'flex-end',
            paddingHorizontal: placement === 'center' ? 20 : 0,
          }}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              {
                alignSelf: placement === 'center' ? 'center' : 'stretch',
                backgroundColor: nativeLiquid ? 'transparent' : '#0E1014',
                borderColor: tone === 'danger' ? 'rgba(248,98,116,0.28)' : 'rgba(255,255,255,0.13)',
                borderRadius: placement === 'center' ? 28 : 0,
                borderTopLeftRadius: 28,
                borderTopRightRadius: 28,
                borderWidth: nativeLiquid ? 0 : 1,
                gap: 14,
                maxHeight: maxCardHeight,
                maxWidth: placement === 'center' ? 400 : undefined,
                overflow: 'hidden',
                paddingHorizontal: 20,
                paddingBottom: placement === 'bottom' ? (keyboardHeight > 0 ? 14 : insets.bottom + 20) : 22,
                paddingTop: placement === 'bottom' ? 12 : 22,
                width: placement === 'center' ? '100%' : undefined,
              },
              glass.shadow,
              style,
            ]}
          >
            <GlassFill
              blur
              glassEffectStyle="regular"
              intensity={54}
              strength={0.18}
              tintColor={glass.iosRegularTint}
            />
            <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
              <Defs>
                <RadialGradient cx="50%" cy="0%" id={`modalGlow-${tone}`} r="72%">
                  <Stop offset="0%" stopColor={glow.color} stopOpacity={glow.opacity} />
                  <Stop offset="100%" stopColor="#0E1014" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect fill={`url(#modalGlow-${tone})`} height="100" width="100" x="0" y="0" />
            </Svg>
            <Sheen strength={0.22} />

            {placement === 'bottom' ? (
              <View
                pointerEvents="none"
                style={{
                  alignSelf: 'center',
                  backgroundColor: 'rgba(255,255,255,0.22)',
                  borderRadius: 2,
                  height: 4,
                  marginBottom: 2,
                  width: 40,
                }}
              />
            ) : null}

            {hasHeader ? (
              <View
                style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 12, justifyContent: 'space-between' }}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  {eyebrow ? (
                    <Text
                      style={{
                        color: tone === 'danger' ? colors.dangerFg : colors.accent,
                        fontFamily: fonts.bold,
                        fontSize: 10.5,
                        letterSpacing: 1.3,
                        textTransform: 'uppercase',
                      }}
                    >
                      {eyebrow}
                    </Text>
                  ) : null}
                  {title ? <Text style={[text.title, { color: colors.text }]}>{title}</Text> : null}
                  {subtitle ? <Text style={[text.body, { color: colors.textMuted }]}>{subtitle}</Text> : null}
                </View>
                {showClose ? (
                  <GlassIconButton
                    accessibilityLabel="Close"
                    icon={<X color={colors.text} size={18} strokeWidth={2} />}
                    onPress={onClose}
                    size={36}
                  />
                ) : null}
              </View>
            ) : null}

            {children}
          </Pressable>
        </Pressable>
      </Animated.View>
    </Modal>
  )
}
