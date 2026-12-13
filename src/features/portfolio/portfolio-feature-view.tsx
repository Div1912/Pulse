import { useRouter } from 'expo-router'
import { useCallback, useMemo } from 'react'
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from 'react-native'

import { useExits } from '@/features/exits/data-access/use-exits'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { useTokenImages } from '@/features/trade/use-token-images'
import { PositionRow } from '@/features/portfolio/ui/portfolio-ui-position'
import { HoldingRow } from '@/features/portfolio/ui/portfolio-ui-row'
import { ApiError } from '@/shared/api/client'
import type { ExitAlert, Holding, Position } from '@/shared/api/types'
import { formatChange } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { TextButton } from '@/shared/ui/button'
import { GroupCard, SectionHeading } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { useMoney } from '@/shared/use-money'

/** Holdings, today's move and Pulse positions for one wallet. Shared by T4 (own wallet) and S15 (read-only lookup). */
export function PortfolioView({ address, readOnly = false }: { address: string; readOnly?: boolean }) {
  const router = useRouter()
  const portfolio = usePortfolio(address)
  const money = useMoney()
  const openToken = useCallback((holding: Holding) => router.push(ROUTES.token(holding.mint)), [router])
  const openPosition = useCallback((position: Position) => router.push(ROUTES.token(position.mint)), [router])

  const data = portfolio.data
  const images = useTokenImages([...(data?.holdings ?? []), ...(data?.positions ?? [])].map((x) => x.mint))
  const exits = useExits()
  // Exits belong to the signed-in trader, so they only show on your own portfolio.
  const showExits = !readOnly && exits.signedIn
  const activeExits = useMemo(() => {
    const map = new Map<string, ExitAlert>()
    for (const e of exits.query.data?.exits ?? []) if (e.status === 'active') map.set(e.mint, e)
    return map
  }, [exits.query.data])
  // Plan §05 screen 4: the first token you hold without a stop loss gets a nudge.
  const unprotected = showExits
    ? (data?.holdings.find((h) => {
        if (h.mint === WRAPPED_SOL) return false
        const e = activeExits.get(h.mint)
        return !e || (e.slPct === null && e.trailPct === null)
      }) ?? null)
    : null
  const up = (data?.change24hUsd ?? 0) >= 0
  const subject = readOnly ? 'this wallet' : 'your holdings'

  if (portfolio.isPending) {
    return (
      <Centered>
        <ActivityIndicator color={colors.accent} />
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
    <ScrollView
      contentContainerStyle={{ paddingBottom: readOnly ? 24 : 150 }}
      refreshControl={
        <RefreshControl
          onRefresh={() => void portfolio.refetch()}
          refreshing={portfolio.isRefetching}
          tintColor={colors.accent}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <View style={{ gap: 4, paddingBottom: 20, paddingTop: 8 }}>
        <Text style={[text.titleXl, tabular, { color: colors.text, fontSize: 40, lineHeight: 46 }]}>
          {money(data.totalValueUsd)}
        </Text>
        {data.change24hUsd !== null && data.change24hPct !== null ? (
          <Text style={[text.body, tabular, { color: up ? colors.up : colors.down }]}>
            {up ? '+' : '−'}
            {money(Math.abs(data.change24hUsd))} ({formatChange(data.change24hPct)}){' '}
            <Text style={{ color: colors.textMuted }}>24h</Text>
          </Text>
        ) : null}
        {data.pnl ? (
          <Text style={[text.body, tabular, { color: colors.textMuted }]}>
            All-time{' '}
            <Text style={{ color: data.pnl.totalUsd >= 0 ? colors.up : colors.down }}>
              {data.pnl.totalUsd >= 0 ? '+' : '−'}
              {money(Math.abs(data.pnl.totalUsd))}
            </Text>
            <Text style={[text.caption, { color: colors.textFaint }]}>
              {'  '}realized {data.pnl.realizedUsd >= 0 ? '+' : '−'}
              {money(Math.abs(data.pnl.realizedUsd))}
            </Text>
          </Text>
        ) : null}
        {data.allTimePnlUsd !== null ? (
          <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
            Pulse trades all-time{' '}
            <Text style={{ color: data.allTimePnlUsd >= 0 ? colors.up : colors.down }}>
              {data.allTimePnlUsd >= 0 ? '+' : '−'}
              {money(Math.abs(data.allTimePnlUsd))}
            </Text>
          </Text>
        ) : null}
        {data.note ? <Text style={[text.caption, { color: colors.riskyFg, paddingTop: 8 }]}>{data.note}</Text> : null}
        {unprotected ? (
          <AppPressable
            accessibilityLabel={`${unprotected.symbol} has no stop loss. Tap to set one.`}
            onPress={() => router.push(ROUTES.exits(unprotected.mint, unprotected.symbol))}
            style={{
              backgroundColor: colors.surface,
              borderRadius: radius.card,
              gap: 2,
              marginTop: 16,
              padding: 16,
            }}
          >
            <Text style={[text.bodyStrong, { color: colors.riskyFg }]}>{unprotected.symbol} has no stop loss</Text>
            <Text style={[text.caption, { color: colors.textMuted }]}>Tap to set one</Text>
          </AppPressable>
        ) : null}
        {data.positions.length > 0 ? (
          <View style={{ paddingTop: 12 }}>
            <SectionHeading title="Positions" />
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
      </View>
      <SectionHeading title="Holdings" />
      <GroupCard>
        {data.holdings.length === 0 ? (
          <Text style={[text.body, { color: colors.textMuted, paddingVertical: 20, textAlign: 'center' }]}>
            {readOnly
              ? 'This wallet holds nothing yet.'
              : 'Nothing in this wallet yet. Tokens you hold will show up here.'}
          </Text>
        ) : (
          data.holdings.map((holding) => (
            <HoldingRow
              exit={activeExits.get(holding.mint) ?? null}
              holding={holding}
              imageUrl={images[holding.mint] ?? null}
              key={holding.mint}
              onPress={openToken}
              showExit={showExits && holding.mint !== WRAPPED_SOL}
            />
          ))
        )}
      </GroupCard>
      <Text style={[text.micro, { color: colors.textFaint, paddingTop: 16, textAlign: 'center' }]}>
        {data.pnl ? 'Profit data by CoinGecko' : 'Data by CoinGecko'} ·{' '}
        {new Date(data.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </Text>
    </ScrollView>
  )
}

const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 12 }}>
      {children}
    </View>
  )
}
