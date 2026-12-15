import { useRouter } from 'expo-router'
import { ChevronRight, Settings, ShieldAlert } from 'lucide-react-native'
import { useCallback, useMemo } from 'react'
import { Text, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

import { useExits } from '@/features/exits/data-access/use-exits'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { useTokenImages } from '@/features/trade/use-token-images'
import { PortfolioHistoryChart } from '@/features/portfolio/ui/portfolio-history-chart'
import { PositionRow } from '@/features/portfolio/ui/portfolio-ui-position'
import { HoldingRow } from '@/features/portfolio/ui/portfolio-ui-row'
import { openDrawer } from '@/features/shell/drawer-store'
import { ApiError } from '@/shared/api/client'
import type { ExitAlert, Holding, Position } from '@/shared/api/types'
import { formatChange } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, tabular, text } from '@/shared/tokens'
import { AllocationBar } from '@/shared/ui/allocation-bar'
import { TextButton } from '@/shared/ui/button'
import { GlassSurface } from '@/shared/ui/glass'
import { GlassIconButton } from '@/shared/ui/glass-button'
import { GroupCard, SectionHeading } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { PulseRefresh, PulseRefreshScrollView } from '@/shared/ui/pulse-refresh'
import { RibbonWave } from '@/shared/ui/ribbon-wave'
import { useMoney } from '@/shared/use-money'

/** Holdings, today's move, allocation bar and Pulse positions for one wallet. */
export function PortfolioView({ address, readOnly = false }: { address: string; readOnly?: boolean }) {
  const router = useRouter()
  const portfolio = usePortfolio(address)
  const money = useMoney()
  const openToken = useCallback((holding: Holding) => router.push(ROUTES.token(holding.mint)), [router])
  const openPosition = useCallback((position: Position) => router.push(ROUTES.token(position.mint)), [router])

  const data = portfolio.data
  const images = useTokenImages([...(data?.holdings ?? []), ...(data?.positions ?? [])].map((x) => x.mint))
  const exits = useExits()
  const showExits = !readOnly && exits.signedIn
  const activeExits = useMemo(() => {
    const map = new Map<string, ExitAlert>()
    for (const e of exits.query.data?.exits ?? []) if (e.status === 'active') map.set(e.mint, e)
    return map
  }, [exits.query.data])

  const unprotected = showExits
    ? (data?.holdings.find((h) => {
        if (NON_EXIT_MINTS.has(h.mint)) return false
        const e = activeExits.get(h.mint)
        return !e || (e.slPct === null && e.trailPct === null)
      }) ?? null)
    : null
  const up = (data?.change24hUsd ?? 0) >= 0
  const subject = readOnly ? 'this wallet' : 'your holdings'

  if (portfolio.isPending) {
    return (
      <Centered>
        <PulseLoader color={colors.accent} />
      </Centered>
    )
  }

  if (portfolio.isError || !data) {
    return (
      <Centered>
        <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>{`Couldn't load ${subject}`}</Text>
        <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
          {portfolio.error instanceof ApiError ? portfolio.error.message : 'Please try again.'}
        </Text>
        <TextButton label="Try again" onPress={() => void portfolio.refetch()} />
      </Centered>
    )
  }

  return (
    <PulseRefresh onRefresh={() => void portfolio.refetch()} refreshing={portfolio.isRefetching}>
      <PulseRefreshScrollView
        contentContainerStyle={{ gap: 16, paddingBottom: readOnly ? 24 : 154, paddingTop: 6 }}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={FadeInDown.duration(260)}>
          <GlassSurface radius={24} strength={0.22} style={{ gap: 12, padding: 20 }}>
            <RibbonWave color={colors.accent} />
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                {readOnly ? 'Wallet balance' : 'Net worth'}
              </Text>
              {!readOnly ? (
                <GlassIconButton
                  accessibilityLabel="Account settings"
                  icon={<Settings color={colors.text} size={16} strokeWidth={1.9} />}
                  onPress={openDrawer}
                  size={32}
                />
              ) : null}
            </View>

            <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 40, lineHeight: 46 }]}>
              {money(data.totalValueUsd)}
            </Text>

            {data.change24hUsd !== null && data.change24hPct !== null ? (
              <Text
                style={[text.caption, tabular, { color: up ? colors.up : colors.down, fontFamily: fonts.semibold }]}
              >
                {up ? '+' : '−'}
                {money(Math.abs(data.change24hUsd))} ({formatChange(data.change24hPct)})
                <Text style={{ color: colors.textMuted, fontFamily: fonts.regular }}> · 24h</Text>
              </Text>
            ) : null}

            {data.pnl || data.allTimePnlUsd !== null ? (
              <View
                style={{
                  borderTopColor: colors.hairline,
                  borderTopWidth: 1,
                  flexDirection: 'row',
                  gap: 16,
                  paddingTop: 12,
                }}
              >
                {data.pnl ? (
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[text.micro, { color: colors.textMuted }]}>All time P&L</Text>
                    <Text
                      style={[text.bodyStrong, tabular, { color: data.pnl.totalUsd >= 0 ? colors.up : colors.down }]}
                    >
                      {data.pnl.totalUsd >= 0 ? '+' : '−'}
                      {money(Math.abs(data.pnl.totalUsd))}
                    </Text>
                    <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                      Realized {data.pnl.realizedUsd >= 0 ? '+' : '−'}
                      {money(Math.abs(data.pnl.realizedUsd))}
                    </Text>
                  </View>
                ) : null}
                {data.allTimePnlUsd !== null ? (
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[text.micro, { color: colors.textMuted }]}>Pulse trades</Text>
                    <Text
                      style={[text.bodyStrong, tabular, { color: data.allTimePnlUsd >= 0 ? colors.up : colors.down }]}
                    >
                      {data.allTimePnlUsd >= 0 ? '+' : '−'}
                      {money(Math.abs(data.allTimePnlUsd))}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <AllocationBar holdings={data.holdings} totalUsd={data.totalValueUsd} />
            <PortfolioHistoryChart address={address} />

            {data.note ? (
              <Text style={[text.caption, { color: colors.riskyFg, paddingTop: 4 }]}>{data.note}</Text>
            ) : null}
          </GlassSurface>
        </Animated.View>

        {unprotected ? (
          <AppPressable
            accessibilityLabel={`${unprotected.symbol} has no stop loss. Tap to set one.`}
            onPress={() => router.push(ROUTES.exits(unprotected.mint, unprotected.symbol))}
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface,
              borderColor: 'rgba(245,202,99,0.28)',
              borderRadius: 16,
              borderWidth: 1,
              flexDirection: 'row',
              gap: 11,
              paddingHorizontal: 14,
              paddingVertical: 12,
            }}
          >
            <ShieldAlert color={colors.riskyFg} size={18} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
                {`Set stop loss for ${unprotected.symbol}`}
              </Text>
              <Text style={[text.micro, { color: colors.textMuted }]}>No downside protection active</Text>
            </View>
            <ChevronRight color={colors.textFaint} size={16} />
          </AppPressable>
        ) : null}

        {data.positions.length > 0 ? (
          <View style={{ gap: 6 }}>
            <SectionHeading title="Active Positions" />
            <GroupCard>
              {data.positions.map((position) => (
                <PositionRow
                  imageUrl={images[position.mint] ?? null}
                  key={position.mint}
                  onPress={openPosition}
                  position={position}
                />
              ))}
            </GroupCard>
          </View>
        ) : null}

        <View style={{ gap: 6 }}>
          <SectionHeading title={`Holdings (${data.holdings.length})`} />
          <GroupCard>
            {data.holdings.length === 0 ? (
              <Text style={[text.body, { color: colors.textMuted, paddingVertical: 20, textAlign: 'center' }]}>
                {readOnly
                  ? 'This wallet holds nothing yet.'
                  : 'Nothing in this wallet yet. Tokens you hold will show up here.'}
              </Text>
            ) : (
              data.holdings.map((holding, idx) => (
                <HoldingRow
                  exit={activeExits.get(holding.mint) ?? null}
                  holding={holding}
                  imageUrl={images[holding.mint] ?? null}
                  key={holding.mint}
                  last={idx === data.holdings.length - 1}
                  onPress={openToken}
                  showExit={showExits && !NON_EXIT_MINTS.has(holding.mint)}
                  totalUsd={data.totalValueUsd}
                />
              ))
            )}
          </GroupCard>
        </View>
      </PulseRefreshScrollView>
    </PulseRefresh>
  )
}

const NON_EXIT_MINTS = new Set([
  'So11111111111111111111111111111111111111112', // SOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
])

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 12 }}>
      {children}
    </View>
  )
}
