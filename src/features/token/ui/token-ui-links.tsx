import { ExternalLink, Globe, Send } from 'lucide-react-native'
import { Linking, ScrollView, Text } from 'react-native'

import type { TokenLinks } from '@/shared/api/types'
import { colors, fonts, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

function isAllowedUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname.includes('.')
  } catch {
    return false
  }
}

/** Allow-listed token links row (R4). Missing socials are omitted so there are zero dead buttons. */
export function TokenLinksRow({ links }: { links?: TokenLinks }) {
  if (!links) return null
  const items: { id: string; label: string; url: string }[] = []
  if (links.website && isAllowedUrl(links.website)) items.push({ id: 'web', label: 'Website', url: links.website })
  if (links.twitter && isAllowedUrl(links.twitter)) items.push({ id: 'x', label: 'X', url: links.twitter })
  if (links.telegram && isAllowedUrl(links.telegram)) items.push({ id: 'tg', label: 'Telegram', url: links.telegram })
  if (isAllowedUrl(links.dexscreener)) items.push({ id: 'dex', label: 'DexScreener', url: links.dexscreener })
  if (isAllowedUrl(links.solscan)) items.push({ id: 'solscan', label: 'Solscan', url: links.solscan })
  if (items.length === 0) return null

  return (
    <ScrollView contentContainerStyle={{ gap: 8 }} horizontal showsHorizontalScrollIndicator={false}>
      {items.map((item) => (
        <AppPressable
          accessibilityLabel={`Open ${item.label}`}
          key={item.id}
          onPress={() => void Linking.openURL(item.url)}
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface,
            borderColor: colors.hairline,
            borderRadius: 999,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 7,
          }}
        >
          {item.id === 'web' ? (
            <Globe color={colors.textMuted} size={13} />
          ) : item.id === 'tg' ? (
            <Send color={colors.textMuted} size={13} />
          ) : (
            <ExternalLink color={colors.textMuted} size={13} />
          )}
          <Text style={[text.micro, { color: colors.text, fontFamily: fonts.semibold }]}>{item.label}</Text>
        </AppPressable>
      ))}
    </ScrollView>
  )
}
