import { useEffect, useState } from 'react'
import { Dimensions, Keyboard, Platform, useWindowDimensions, type ScaledSize } from 'react-native'
import { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated'

const KEYBOARD_EASING = Easing.bezier(0.16, 1, 0.3, 1)

/**
 * Tracks soft-keyboard height in dp and exposes a matching GPU-animated `paddingBottom` style.
 *
 * - `inModal = true` (default for translucent `Modal` dialogs): Android `Modal` windows ignore
 *   `adjustResize`, so the full `keyboardHeight` is applied whenever the keyboard is visible.
 * - `inModal = false` (main activity `Screen`): detects whether native `adjustResize` already shrank
 *   the window height so content lifts cleanly above the keyboard without double-padding.
 */
export function useKeyboardAvoidance({
  active = true,
  extraGap = 0,
  inModal = true,
}: {
  active?: boolean
  extraGap?: number
  inModal?: boolean
} = {}) {
  const { height: windowHeight } = useWindowDimensions()
  const [state, setState] = useState(() => ({
    baseWindowHeight: Dimensions.get('window').height,
    kbHeight: 0,
  }))

  useEffect(() => {
    if (!active) {
      const t = setTimeout(() => {
        setState({ baseWindowHeight: Dimensions.get('window').height, kbHeight: 0 })
      }, 0)
      return () => clearTimeout(t)
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'

    const onDim = Dimensions.addEventListener('change', ({ window }: { window: ScaledSize }) => {
      setState((prev) => (prev.kbHeight === 0 ? { baseWindowHeight: window.height, kbHeight: 0 } : prev))
    })

    const onShow = Keyboard.addListener(showEvent, (e) => {
      const h = Math.max(0, Math.round(e.endCoordinates.height))
      setState((prev) => ({
        baseWindowHeight: prev.kbHeight === 0 ? Dimensions.get('window').height : prev.baseWindowHeight,
        kbHeight: h,
      }))
    })

    const onHide = Keyboard.addListener(hideEvent, () => {
      setState({ baseWindowHeight: Dimensions.get('window').height, kbHeight: 0 })
    })

    return () => {
      onDim.remove()
      onShow.remove()
      onHide.remove()
    }
  }, [active])

  const windowShrink = inModal ? 0 : Math.max(0, state.baseWindowHeight - windowHeight)
  const effectiveHeight = active && state.kbHeight > 0 ? Math.max(0, state.kbHeight - windowShrink) : 0
  const targetPadding = effectiveHeight > 0 ? effectiveHeight + extraGap : 0
  const animDuration = Platform.OS === 'ios' ? 250 : 210

  const animatedPaddingStyle = useAnimatedStyle(() => ({
    paddingBottom: withTiming(targetPadding, {
      duration: animDuration,
      easing: KEYBOARD_EASING,
    }),
  }))

  return {
    animatedPaddingStyle,
    keyboardHeight: effectiveHeight,
    keyboardVisible: effectiveHeight > 0,
    windowHeight: inModal ? Math.max(windowHeight, state.baseWindowHeight) : windowHeight,
  }
}
