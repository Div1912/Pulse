import { useVideoPlayer, VideoView } from 'expo-video'
import { StyleSheet, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import type { VisualProps } from '@/features/onboarding/ui/onboarding-ui-visuals'
import { colors } from '@/shared/tokens'

// Clips live in assets/videos. They play muted and loop; Metro bundles them with the app.
const SLIDE_1 = require('../../../../assets/videos/slide-1.mp4') as number
const SLIDE_2 = require('../../../../assets/videos/slide-2.mp4') as number

/** Fades every edge of the clip into the app background so it never looks like a pasted-in box. */
function EdgeFade({ height, width }: VisualProps) {
  const band = Math.round(Math.min(width, height) * 0.22)
  return (
    <Svg height={height} pointerEvents="none" style={StyleSheet.absoluteFill} width={width}>
      <Defs>
        <LinearGradient id="ft" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={1} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id="fl" x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={1} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id="fr" x1="1" x2="0" y1="0" y2="0">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={1} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect fill="url(#ft)" height={band} width={width} x={0} y={0} />
      <Rect fill="url(#fl)" height={height} width={band} x={0} y={0} />
      <Rect fill="url(#fr)" height={height} width={band} x={width - band} y={0} />
    </Svg>
  )
}

function ClipVisual({ height, source, width }: VisualProps & { source: number }) {
  const player = useVideoPlayer(source, (p) => {
    p.loop = true
    p.muted = true
    p.play()
  })
  return (
    <View style={{ backgroundColor: colors.bg, height, overflow: 'hidden', width }}>
      <VideoView
        allowsPictureInPicture={false}
        contentFit="cover"
        nativeControls={false}
        player={player}
        pointerEvents="none"
        style={{ height, width }}
      />
      <EdgeFade height={height} width={width} />
    </View>
  )
}

export const ClipOneVisual = (props: VisualProps) => <ClipVisual {...props} source={SLIDE_1} />
export const ClipTwoVisual = (props: VisualProps) => <ClipVisual {...props} source={SLIDE_2} />
