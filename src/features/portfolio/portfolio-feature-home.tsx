import { FlashList } from '@shopify/flash-list'
import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { useCallback } from 'react'
import { ActivityIndicator, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { PositionRow } from '@/features/portfolio/ui/portfolio-ui-position'
import { HoldingRow } from '@/features/portfolio/ui/portfolio-ui-row'
import { ApiError } from '@/shared/api/client'
import type { Holding, Position } from '@/shared/api/types'
import { formatChange, formatUsd } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, tabular, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { Screen } from '@/shared/ui/screen'

/** T4 Portfolio. Wallet holdings for now; Pulse positions with exits come with the trade flow. */
export function PortfolioFeatureHome() {
  const router = useRouter()
  const session = useStore($session)
  const wallet = session?.user.wallet ?? null
  const portfolio = usePortfolio(wallet)
  const openToken = useCallback((holding: Holding) => router.push(ROUTES.token(holding.mint)), [router])
  const openPosition = useCallback((position: Position) => router.push(ROUTES.token(position.mint)), [router])

  const data = portfolio.data
  const up = (data?.change24hUsd ?? 0) >= 0

  return (
    <Screen tabbed>
      <AppHeader connected={wallet !== null} onWalletPress={wallet ? undefined : () => router.push(ROUTES.connect)} />

      {wallet === null ? (
        <Centered>
          <Text style={[text.title, { color: colors.text, textAlign: 'center' }]}>See your holdings</Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            Connect your wallet to see what you hold and how it moved today.
          </Text>
          <View style={{ alignSelf: 'stretch', marginTop: 8 }}>
            <PrimaryButton label="Connect wallet" onPress={() => router.push(ROUTES.connect)} />
          </View>
        </Centered>
      ) : portfolio.isPending ? (
        <Centered>
          <ActivityIndicator color={colors.accent} />
        </Centered>
      ) : portfolio.isError || !data ? (
        <Centered>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
            {"Couldn't load your holdings"}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {portfolio.error instanceof ApiError ? portfolio.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void portfolio.refetch()} />
        </Centered>
      ) : (
        <FlashList
          ListEmptyComponent={
            <Text style={[text.body, { color: colors.textMuted, paddingTop: 24, textAlign: 'center' }]}>
              Nothing in this wallet yet. Tokens you hold will show up here.
            </Text>
          }
          ListFooterComponent={
            <Text style={[text.micro, { color: colors.textFaint, paddingTop: 16, textAlign: 'center' }]}>
              Data by CoinGecko ·{' '}
              {new Date(data.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
          }
          ListHeaderComponent={
            <View style={{ gap: 4, paddingBottom: 20, paddingTop: 8 }}>
              <Text style={[text.titleXl, tabular, { color: colors.text, fontSize: 40, lineHeight: 46 }]}>
                {formatUsd(data.totalValueUsd)}
              </Text>
              {data.change24hUsd !== null && data.change24hPct !== null ? (
                <Text style={[text.body, tabular, { color: up ? colors.up : colors.down }]}>
                  {up ? '+' : '−'}
                  {formatUsd(data.change24hUsd)} ({formatChange(data.change24hPct)}){' '}
                  <Text style={{ color: colors.textMuted }}>24h</Text>
                </Text>
              ) : null}
              {data.allTimePnlUsd !== null ? (
                <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                  Pulse trades all-time{' '}
                  <Text style={{ color: data.allTimePnlUsd >= 0 ? colors.up : colors.down }}>
                    {data.allTimePnlUsd >= 0 ? '+' : '−'}
                    {formatUsd(Math.abs(data.allTimePnlUsd))}
                  </Text>
                </Text>
              ) : null}
              {data.positions.length > 0 ? (
                <View style={{ paddingTop: 20 }}>
                  <Text style={[text.headline, { color: colors.text }]}>Positions</Text>
                  {data.positions.map((position) => (
                    <PositionRow key={position.mint} onPress={openPosition} position={position} />
                  ))}
                </View>
              ) : null}
              <Text style={[text.headline, { color: colors.text, paddingTop: 20 }]}>Holdings</Text>
            </View>
          }
          data={data.holdings}
          keyExtractor={(holding) => holding.mint}
          onRefresh={() => void portfolio.refetch()}
          refreshing={portfolio.isRefetching}
          renderItem={({ item }) => <HoldingRow holding={item} onPress={openToken} />}
          showsVerticalScrollIndicator={false}
        />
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
