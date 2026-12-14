import { memo } from 'react'

import { AnimatedHeaderBg } from '@/shared/ui/animated-header-bg'

const MARKETS_HEADER_IMG = require('../../../../assets/images/markets-header.jpg') as number

/** Animated chess master header backdrop tailored for the Markets tab. */
export const MarketsHeaderBg = memo(function MarketsHeaderBg({ heightOffset = 252 }: { heightOffset?: number }) {
  return (
    <AnimatedHeaderBg
      contentPosition={{ left: '54%', top: '28%' }}
      heightOffset={heightOffset}
      idPrefix="markets"
      source={MARKETS_HEADER_IMG}
    />
  )
})
