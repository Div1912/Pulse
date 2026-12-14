import { useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, Text, View } from 'react-native'

import { useChart, useToken } from '@/features/token/data-access/use-token'
import { TokenBuy } from '@/features/token/ui/token-ui-buy'
import { TokenChart } from '@/features/token/ui/token-ui-chart'
import { TokenSmart } from '@/features/token/ui/token-ui-smart'
import { TokenPosition } from '@/features/token/ui/token-ui-position'
import { TokenStats } from '@/features/token/ui/token-ui-stats'
import { ApiError } from '@/shared/api/client'
import type { ChartRange } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { formatChange, formatUsdPrice } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { TextButton } from '@/shared/ui/button'
import { GlassSurface } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

/** S5 Token + buy (reference panel 2). */
export function TokenFeatureDetail({ mint }: { mint: string }) {
  const router = useRouter()
  const [range, setRange] = useState<ChartRange>('1h')
  const token = useToken(mint)
  const chart = useChart(mint, range)

  const closes = chart.data?.candles.map((candle) => candle[4]) ?? []
  const times = chart.data?.candles.map((candle) => candle[0]) ?? []
  const first = chart.data?.candles[0]?.[1]
  const last = closes[closes.length - 1]
  // Change over the chosen range, from the same candles that are drawn.
  const rangeChange = first && last !== undefined && first > 0 ? ((last - first) / first) * 100 : null
  const up = rangeChange === null ? true : rangeChange >= 0
  const color = up ? colors.up : colors.down

  const chartEmpty = chart.isPending
    ? 'Loading chart…'
    : closes.length < 2
      ? 'Not enough trades in this range to draw a chart.'
      : null

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, marginLeft: -12 }}>
        <BackButton onPress={back} />
        {token.data ? (
          <>
            <TokenAvatar imageUrl={token.data.imageUrl} size={36} symbol={token.data.symbol} />
            <View style={{ marginLeft: 8 }}>
              <Text style={[text.bodyStrong, { color: colors.text }]}>{token.data.symbol}</Text>
              <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
                {token.data.name}
              </Text>
            </View>
          </>
        ) : null}
      </View>

      {token.isPending ? (
        <Centered>
          <PulseLoader color={colors.accent} />
        </Centered>
      ) : token.isError || !token.data ? (
        <Centered>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
            {"Couldn't load this token"}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {token.error instanceof ApiError ? token.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void token.refetch()} />
        </Centered>
      ) : (
        <ScrollView
          contentContainerStyle={{ gap: 20, paddingBottom: 16, paddingTop: 8 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
            <Text style={[text.titleXl, tabular, { color: colors.text }]}>{formatUsdPrice(token.data.priceUsd)}</Text>
            <View
              style={{
                backgroundColor: color + '26',
                borderRadius: radius.pill,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text style={[text.label, tabular, { color }]}>
                {formatChange(rangeChange ?? token.data.change1hPct)} ({rangeChange === null ? '1h' : range})
              </Text>
            </View>
          </View>

          <TokenChart closes={closes} color={color} empty={chartEmpty} onRange={setRange} range={range} times={times} />
          <TokenStats token={token.data} />
          <TokenPosition token={token.data} />
          <TokenSmart mint={token.data.mint} />
          <TokenBuy token={token.data} />
          <GlassSurface
            radius={20}
            style={{
              padding: 16,
            }}
          >
            <AppPressable
              accessibilityLabel="Predict the next candle"
              onPress={() => router.push(ROUTES.predict(token.data.mint, token.data.symbol))}
              style={{ gap: 3 }}
            >
              <Text style={[text.bodyStrong, { color: colors.text }]}>Predict the next candle</Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>Free · Points only, nothing to buy.</Text>
            </AppPressable>
          </GlassSurface>

          <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
            Data by CoinGecko ·{' '}
            {new Date(token.data.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </ScrollView>
      )}
    </Screen>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 12 }}>
      {children}
    </View>
  )
}
