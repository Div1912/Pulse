import { useRouter } from 'expo-router'
import { Bell, Star } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'

import { usePriceAlerts } from '@/features/alerts/data-access/use-price-alerts'
import { PriceAlertSheet } from '@/features/alerts/ui/price-alert-sheet'
import { $session } from '@/features/auth/session-store'
import { useExits } from '@/features/exits/data-access/use-exits'
import { useWatchlist } from '@/features/feed/watchlist-store'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { useChart, useToken } from '@/features/token/data-access/use-token'
import { TokenBuy } from '@/features/token/ui/token-ui-buy'
import { TokenChart, type ChartLevelLine } from '@/features/token/ui/token-ui-chart'
import { TokenLinksRow } from '@/features/token/ui/token-ui-links'
import { useStore } from '@nanostores/react'
import { TokenSmart } from '@/features/token/ui/token-ui-smart'
import { TokenPosition } from '@/features/token/ui/token-ui-position'
import { TokenStats } from '@/features/token/ui/token-ui-stats'
import { TokenTrades } from '@/features/token/ui/token-ui-trades'
import { LimitOrderSheet } from '@/features/trade/limit-order-sheet'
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
  const [alertSheetOpen, setAlertSheetOpen] = useState(false)
  const [limitSheetOpen, setLimitSheetOpen] = useState(false)
  const [alertInitialPrice, setAlertInitialPrice] = useState<number | null>(null)
  const session = useStore($session)
  const token = useToken(mint)
  const chart = useChart(mint, range)
  const priceAlerts = usePriceAlerts()
  const exits = useExits()
  const portfolio = usePortfolio(session?.user.wallet ?? null)
  const watchlist = useWatchlist()
  const starred = watchlist.isStarred(mint)
  const activeAlertsCount = priceAlerts.alerts.filter((a) => a.mint === mint && a.enabled).length

  const chartLevels = useMemo<ChartLevelLine[]>(() => {
    const out: ChartLevelLine[] = []
    const pos = portfolio.data?.positions?.find((p) => p.mint === mint)
    if (pos && pos.avgEntryUsd !== null && pos.avgEntryUsd > 0) {
      out.push({ color: '#38BDF8', id: 'entry', label: 'ENTRY', priceUsd: pos.avgEntryUsd })
    }
    const exit = exits.query.data?.exits.find((e) => e.mint === mint && e.status === 'active')
    if (exit?.tpPriceUsd && exit.tpPriceUsd > 0) {
      out.push({ color: colors.up, id: 'tp', label: 'TP', priceUsd: exit.tpPriceUsd })
    }
    if (exit?.slPriceUsd && exit.slPriceUsd > 0) {
      out.push({ color: colors.down, id: 'sl', label: 'SL', priceUsd: exit.slPriceUsd })
    }
    for (const pa of priceAlerts.alerts) {
      if (pa.mint === mint && pa.enabled && pa.targetPriceUsd && pa.targetPriceUsd > 0) {
        out.push({ color: '#F59E0B', id: `pa-${pa.id}`, label: 'ALERT', priceUsd: pa.targetPriceUsd })
      }
    }
    return out
  }, [exits.query.data?.exits, mint, portfolio.data?.positions, priceAlerts.alerts])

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
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={[text.bodyStrong, { color: colors.text }]}>{token.data.symbol}</Text>
              <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
                {token.data.name}
              </Text>
            </View>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
              <AppPressable
                accessibilityLabel={
                  starred ? `Remove ${token.data.symbol} from watchlist` : `Star ${token.data.symbol}`
                }
                onPress={() => watchlist.toggle(token.data.mint)}
                style={{
                  alignItems: 'center',
                  backgroundColor: starred ? colors.accentTint : colors.surface,
                  borderColor: starred ? 'rgba(97,238,129,0.34)' : colors.hairline,
                  borderRadius: 12,
                  borderWidth: 1,
                  height: 36,
                  justifyContent: 'center',
                  width: 36,
                }}
              >
                <Star
                  color={starred ? colors.accent : colors.text}
                  fill={starred ? colors.accent : 'transparent'}
                  size={16}
                />
              </AppPressable>
              <AppPressable
                accessibilityLabel={`Set price alert for ${token.data.symbol}`}
                onPress={() => {
                  setAlertInitialPrice(null)
                  setAlertSheetOpen(true)
                }}
                style={{
                  alignItems: 'center',
                  backgroundColor: activeAlertsCount > 0 ? colors.accentTint : colors.surface,
                  borderColor: activeAlertsCount > 0 ? 'rgba(97,238,129,0.34)' : colors.hairline,
                  borderRadius: 12,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: 4,
                  height: 36,
                  justifyContent: 'center',
                  paddingHorizontal: activeAlertsCount > 0 ? 10 : 0,
                  width: activeAlertsCount > 0 ? undefined : 36,
                }}
              >
                <Bell color={activeAlertsCount > 0 ? colors.accent : colors.text} size={16} />
                {activeAlertsCount > 0 ? (
                  <Text style={[text.micro, tabular, { color: colors.accent, fontWeight: '700' }]}>
                    {activeAlertsCount}
                  </Text>
                ) : null}
              </AppPressable>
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

          <TokenChart
            candles={chart.data?.candles ?? []}
            closes={closes}
            color={color}
            empty={chartEmpty}
            levels={chartLevels}
            onRange={setRange}
            onSetAlertAtPrice={(price) => {
              setAlertInitialPrice(price)
              setAlertSheetOpen(true)
            }}
            range={range}
            times={times}
          />
          <TokenStats token={token.data} />
          <TokenLinksRow links={token.data.links} />
          <TokenPosition token={token.data} />
          <TokenSmart mint={token.data.mint} />
          <TokenTrades mint={token.data.mint} />
          <TokenBuy token={token.data} />
          <GlassSurface radius={18} style={{ padding: 15 }}>
            <AppPressable
              accessibilityLabel={`Place a limit order on ${token.data.symbol}`}
              onPress={() => setLimitSheetOpen(true)}
              style={{ gap: 2 }}
            >
              <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14.5 }]}>Spot limit order</Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                Buy or sell {token.data.symbol} at an exact target price via Jupiter Trigger V2
              </Text>
            </AppPressable>
          </GlassSurface>
          <GlassSurface
            radius={18}
            style={{
              padding: 15,
            }}
          >
            <AppPressable
              accessibilityLabel="Predict the next candle"
              onPress={() => router.push(ROUTES.predict(token.data.mint, token.data.symbol))}
              style={{ gap: 2 }}
            >
              <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14.5 }]}>Predict next candle</Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>Call 1m, 5m, or 10m direction</Text>
            </AppPressable>
          </GlassSurface>
        </ScrollView>
      )}
      {token.data ? (
        <>
          <PriceAlertSheet
            currentPriceUsd={Number(token.data.priceUsd) || 0}
            initialTargetPriceUsd={alertInitialPrice}
            mint={token.data.mint}
            onClose={() => setAlertSheetOpen(false)}
            symbol={token.data.symbol}
            visible={alertSheetOpen}
          />
          <LimitOrderSheet
            currentPriceUsd={Number(token.data.priceUsd) || 0}
            mint={token.data.mint}
            onClose={() => setLimitSheetOpen(false)}
            symbol={token.data.symbol}
            visible={limitSheetOpen}
          />
        </>
      ) : null}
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
