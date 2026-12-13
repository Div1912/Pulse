import { BlurView } from 'expo-blur'
import { memo } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg'

import { colors } from '@/shared/tokens'

/** Border of a glass piece: a thin, slightly bright edge, like light catching the rim. */
export const GLASS_EDGE = 'rgba(255,255,255,0.16)'
/** Fill of a plain (dark) glass piece. */
export const GLASS_FILL = 'rgba(255,255,255,0.07)'

/** The light running down a glass surface: bright at the top edge, fading out by the middle. */
export function Sheen({ strength = 0.2 }: { strength?: number }) {
  return (
    <Svg height="100%" pointerEvents="none" preserveAspectRatio="none" style={StyleSheet.absoluteFill} width="100%">
      <Defs>
        <LinearGradient id="sheen" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={strength} />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={strength * 0.12} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect fill="url(#sheen)" height="100%" width="100%" />
    </Svg>
  )
}

/** Drop this as the first child of a rounded, `overflow: hidden` surface to make it glass. */
export function GlassFill({ blur = false, strength = 0.2 }: { blur?: boolean; strength?: number }) {
  return (
    <>
      {blur ? <BlurView intensity={28} pointerEvents="none" style={StyleSheet.absoluteFill} tint="dark" /> : null}
      <Sheen strength={strength} />
    </>
  )
}

/** A frosted-glass panel: blur, a faint white fill, a bright rim and a soft light from the top. */
export function GlassView({
  blur = true,
  children,
  radius = 24,
  style,
}: {
  blur?: boolean
  children?: React.ReactNode
  radius?: number
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View
      style={[
        {
          backgroundColor: GLASS_FILL,
          borderColor: GLASS_EDGE,
          borderRadius: radius,
          borderWidth: 1,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <GlassFill blur={blur} />
      {children}
    </View>
  )
}

/** Where the faint "stars" sit, as [x %, y %, size]. Fixed so the sky never jumps between renders. */
const SPECKS: readonly (readonly [number, number, number])[] = [
  [8, 6, 1.2],
  [18, 14, 0.9],
  [27, 4, 1.4],
  [36, 11, 0.8],
  [45, 7, 1.1],
  [54, 16, 0.9],
  [63, 5, 1.3],
  [72, 12, 0.8],
  [81, 8, 1.2],
  [91, 15, 0.9],
  [13, 24, 0.8],
  [31, 22, 1.1],
  [49, 27, 0.8],
  [67, 23, 1],
  [86, 29, 0.9],
  [94, 5, 1],
  [4, 17, 0.8],
  [58, 31, 0.7],
]

/** The app's backdrop: near-black with a soft teal glow rising from the top and a scatter of faint specks. */
export const AppBackdrop = memo(function AppBackdrop() {
  return (
    <Svg height="100%" pointerEvents="none" preserveAspectRatio="none" style={StyleSheet.absoluteFill} width="100%">
      <Defs>
        <RadialGradient cx="0.22" cy="0" id="glow" r="0.9" rx="1.0" ry="0.42">
          <Stop offset="0" stopColor="#1E8F7A" stopOpacity={0.42} />
          <Stop offset="0.55" stopColor="#13524F" stopOpacity={0.16} />
          <Stop offset="1" stopColor="#131314" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient cx="1" cy="0.08" id="glow2" r="0.6" rx="0.7" ry="0.3">
          <Stop offset="0" stopColor="#2F6FA3" stopOpacity={0.18} />
          <Stop offset="1" stopColor="#131314" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect fill={colors.bg} height="100%" width="100%" />
      <Rect fill="url(#glow)" height="100%" width="100%" />
      <Rect fill="url(#glow2)" height="100%" width="100%" />
      {SPECKS.map(([x, y, size]) => (
        <Circle cx={`${x}%`} cy={`${y}%`} fill="#FFFFFF" fillOpacity={0.32} key={`${x}-${y}`} r={size} />
      ))}
    </Svg>
  )
})
