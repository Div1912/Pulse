import type * as ExpoVideo from 'expo-video'
import { View } from 'react-native'

import { CoinsVisual, ExitVisual, type VisualProps } from '@/features/onboarding/ui/onboarding-ui-visuals'

/** expo-video is a native module. A build made before it was added doesn't have it, so the code animations stand in. */
let video: typeof ExpoVideo | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  video = require('expo-video') as typeof ExpoVideo
} catch {
  video = null
}

// Clips live in assets/videos. They play muted and loop; Metro bundles them with the app. Each clip is shown whole
// (never cropped or zoomed), and its edges were faded to the app background colour (#131314) when it was encoded, so
// the picture melts into the page instead of sitting in a box.
const SLIDE_1 = require('../../../../assets/videos/slide-1.mp4') as number
const SLIDE_2 = require('../../../../assets/videos/slide-2.mp4') as number

/** Width ÷ height of each encoded clip (720×1024 and 720×822). */
const ASPECT_1 = 720 / 1024
const ASPECT_2 = 720 / 822

function ClipVisual({ aspect, height, source, width }: VisualProps & { aspect: number; source: number }) {
  const { useVideoPlayer, VideoView } = video as typeof ExpoVideo
  const player = useVideoPlayer(source, (p) => {
    p.loop = true
    p.muted = true
    p.play()
  })
  // The player is sized to the clip itself, so there are no empty bars (Android paints those black).
  const h = Math.min(height, width / aspect)
  return (
    <View style={{ alignItems: 'center', height, justifyContent: 'center', width }}>
      <VideoView
        allowsPictureInPicture={false}
        contentFit="contain"
        nativeControls={false}
        player={player}
        pointerEvents="none"
        style={{ height: h, width: h * aspect }}
      />
    </View>
  )
}

export const ClipOneVisual = (props: VisualProps) =>
  video ? <ClipVisual {...props} aspect={ASPECT_1} source={SLIDE_1} /> : <CoinsVisual {...props} />
export const ClipTwoVisual = (props: VisualProps) =>
  video ? <ClipVisual {...props} aspect={ASPECT_2} source={SLIDE_2} /> : <ExitVisual {...props} />
