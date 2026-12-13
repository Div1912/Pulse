import { Text, View } from 'react-native'

import { colors, fonts } from '@/shared/tokens'

/** A round letter avatar for the signed-in wallet (its .skr name or first address character). No stored picture. */
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const letter = (name.replace(/^[^A-Za-z0-9]+/, '')[0] ?? 'P').toUpperCase()
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: colors.accentTint,
        borderColor: colors.accent,
        borderRadius: size / 2,
        borderWidth: 1,
        height: size,
        justifyContent: 'center',
        width: size,
      }}
    >
      <Text style={{ color: colors.accent, fontFamily: fonts.bold, fontSize: size * 0.44 }}>{letter}</Text>
    </View>
  )
}
