import { memo, type ReactNode } from 'react'
import Animated, { useAnimatedStyle, useReducedMotion, type SharedValue } from 'react-native-reanimated'

/**
 * Silky scroll-driven Notification Center fold wrapper for top Home cards:
 * uses continuous C-infinity cubic/trig curves (no piecewise kinks or 3D raster flicker)
 * so top cards compress into a stack and dissolve smoothly into `AppHeader`.
 */
export const HeroFoldCard = memo(function HeroFoldCard({
  children,
  endY = -14,
  fadePower = 1.35,
  foldEnd,
  foldStart,
  lag = 26,
  minScale = 0.86,
  scrollY,
  zIndex,
}: {
  children: ReactNode
  endY?: number
  fadePower?: number
  foldEnd: number
  foldStart: number
  lag?: number
  minScale?: number
  scrollY: SharedValue<number>
  zIndex: number
}) {
  const reducedMotion = Boolean(useReducedMotion())

  const animStyle = useAnimatedStyle(() => {
    const span = Math.max(1, foldEnd - foldStart)
    const raw = (scrollY.value - foldStart) / span
    const p = raw < 0 ? 0 : raw > 1 ? 1 : raw
    const smooth = p * p * (3 - 2 * p)

    if (reducedMotion) {
      return {
        opacity: 1 - smooth,
      }
    }

    const translateY = lag * Math.sin(p * Math.PI) * (1 - 0.45 * p) + endY * smooth * p
    const scale = 1 - (1 - minScale) * smooth
    const opacity = 1 - Math.pow(p, fadePower)

    return {
      opacity,
      transform: [{ translateY }, { scale }],
    }
  })

  return (
    <Animated.View renderToHardwareTextureAndroid style={[{ zIndex }, animStyle]}>
      {children}
    </Animated.View>
  )
})
