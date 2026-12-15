import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import {
  Banknote,
  BadgeDollarSign,
  ChartCandlestick,
  Coins,
  Flame,
  Landmark,
  Laugh,
  Layers,
  Sparkles,
  Star,
  TrendingUp,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react-native'
import { ScrollView, Text, View } from 'react-native'

import { api, ApiError } from '@/shared/api/client'
import type { ExploreItem, ExploreResponse } from '@/shared/api/types'
import { formatCompactUsd } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, tabular, text } from '@/shared/tokens'
import { TextButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

const ICON: Record<ExploreItem['id'], LucideIcon> = {
  defi: Landmark,
  memes: Laugh,
  new: Sparkles,
  perps: ChartCandlestick,
  smart: Users,
  stables: BadgeDollarSign,
  staking: Layers,
  stocks: Banknote,
  top: Coins,
  trending: TrendingUp,
  watchlist: Star,
}

/** Every market category Pulse covers, with its 24-hour volume. A row opens that list (or the perps hub). */
export function ExploreFeature() {
  const router = useRouter()
  const query = useQuery({
    queryFn: () => api<ExploreResponse>('/explore', { timeoutMs: 30_000 }),
    queryKey: ['explore'],
    staleTime: 5 * 60_000,
  })
  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.markets))
  const open = (id: ExploreItem['id']) =>
    id === 'perps' ? router.push(ROUTES.perps) : router.replace(ROUTES.marketsTab(id))

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <Flame color={colors.accent} size={22} />
          <Text style={[text.titleXl, { color: colors.text }]}>Explore markets</Text>
        </View>
        <AppPressable
          accessibilityLabel="Close"
          onPress={close}
          style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
        >
          <X color={colors.text} size={24} />
        </AppPressable>
      </View>
      {query.isPending ? (
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          <PulseLoader color={colors.accent} />
        </View>
      ) : query.isError ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center' }}>
          <Text style={[text.body, { color: colors.textMuted }]}>
            {query.error instanceof ApiError ? query.error.message : 'Couldn’t load markets.'}
          </Text>
          <TextButton label="Try again" onPress={() => void query.refetch()} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ gap: 18, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
          {query.data.groups.map((g) => (
            <View key={g.title}>
              <Text style={[text.headline, { color: colors.textMuted, marginBottom: 4 }]}>{g.title}</Text>
              {g.items.map((item) => {
                const Icon = ICON[item.id]
                return (
                  <AppPressable
                    accessibilityLabel={item.label}
                    key={item.id}
                    onPress={() => open(item.id)}
                    style={{ alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 52 }}
                  >
                    <Icon color={colors.accent} size={22} strokeWidth={1.8} />
                    <Text style={[text.bodyStrong, { color: colors.text, flex: 1 }]}>{item.label}</Text>
                    <Text style={[tabular, { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 }]}>
                      {item.volume24hUsd === null ? '' : formatCompactUsd(item.volume24hUsd)}
                    </Text>
                  </AppPressable>
                )
              })}
            </View>
          ))}
          <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
            24-hour volume. Tokens by CoinGecko, perps by Phoenix.
          </Text>
        </ScrollView>
      )}
    </Screen>
  )
}
