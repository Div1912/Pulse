import { Image } from 'expo-image'
import { memo } from 'react'
import { Text, View } from 'react-native'

import { colors, fonts } from '@/shared/tokens'

/** Token logo, with a letter circle when there is no image or it fails to load. */
export const TokenAvatar = memo(function TokenAvatar({
  imageUrl,
  size = 56,
  symbol,
}: {
  imageUrl: string | null
  size?: number
  symbol: string
}) {
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: colors.surface2,
        borderRadius: size / 2,
        height: size,
        justifyContent: 'center',
        overflow: 'hidden',
        width: size,
      }}
    >
      <Text style={{ color: colors.text, fontFamily: fonts.semibold, fontSize: size * 0.36 }}>
        {symbol.slice(0, 1).toUpperCase()}
      </Text>
      {imageUrl ? (
        <Image
          accessibilityIgnoresInvertColors
          cachePolicy="memory-disk"
          contentFit="cover"
          recyclingKey={imageUrl}
          source={{ uri: imageUrl }}
          style={{ height: size, position: 'absolute', width: size }}
          transition={0}
        />
      ) : null}
    </View>
  )
})
