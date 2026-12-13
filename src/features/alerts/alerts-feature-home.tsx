import { FlashList } from '@shopify/flash-list'
import { useRouter } from 'expo-router'
import { ActivityIndicator, Alert, Text, View } from 'react-native'

import { useAlerts } from '@/features/alerts/data-access/use-alerts'
import { AlertRow } from '@/features/alerts/ui/alerts-ui-row'
import { ApiError } from '@/shared/api/client'
import { ROUTES } from '@/shared/routes'
import { colors, radius, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { Screen } from '@/shared/ui/screen'

/** T5 Alerts inbox: the last 7 days, newest first. Sell buttons arrive with the sell flow. */
export function AlertsFeatureHome() {
  const router = useRouter()
  const { query, readAll, signedIn, turnOn } = useAlerts()
  const data = query.data

  function onTurnOn() {
    turnOn.mutate(undefined, {
      onError: (error) =>
        Alert.alert("Couldn't turn on alerts", error instanceof ApiError ? error.message : 'Please try again.'),
    })
  }

  return (
    <Screen tabbed>
      <AppHeader connected={signedIn} />
      <View style={{ alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between', paddingTop: 4 }}>
        <Text style={[text.title, { color: colors.text }]}>Alerts</Text>
        {data?.enabled && data.unread > 0 ? (
          <TextButton label="Mark all read" onPress={() => readAll.mutate()} />
        ) : null}
      </View>

      {!signedIn ? (
        <Centered>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>Connect to get alerts</Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            We tell you when a coin you hold drops, its liquidity is pulled, or a wallet you follow buys.
          </Text>
          <View style={{ alignSelf: 'stretch', marginTop: 8 }}>
            <PrimaryButton label="Connect wallet" onPress={() => router.push(ROUTES.connect)} />
          </View>
        </Centered>
      ) : query.isPending ? (
        <Centered>
          <ActivityIndicator color={colors.accent} />
        </Centered>
      ) : query.isError || !data ? (
        <Centered>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>{"Couldn't load alerts"}</Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void query.refetch()} />
        </Centered>
      ) : !data.enabled ? (
        <View style={{ paddingTop: 16 }}>
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 8, padding: 20 }}>
            <Text style={[text.headline, { color: colors.text }]}>Know before it dumps</Text>
            <Text style={[text.body, { color: colors.textMuted }]}>
              Get an alert when a coin you hold falls 15% in 30 minutes, or when its pool liquidity drops 30% in an
              hour. Follow a smart wallet and we tell you when it buys $500 or more.
            </Text>
            <View style={{ marginTop: 8 }}>
              <PrimaryButton label="Turn on alerts" loading={turnOn.isPending} onPress={onTurnOn} />
            </View>
          </View>
        </View>
      ) : (
        <FlashList
          contentContainerStyle={{ paddingTop: 8 }}
          data={data.alerts}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <View style={{ gap: 6, paddingTop: 48 }}>
              <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>No alerts this week</Text>
              <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
                We check the coins you hold every minute and will show anything unusual here.
              </Text>
            </View>
          }
          ListFooterComponent={
            <Text style={[text.micro, { color: colors.textFaint, paddingTop: 16, textAlign: 'center' }]}>
              Data by CoinGecko
            </Text>
          }
          onRefresh={() => void query.refetch()}
          refreshing={query.isRefetching}
          renderItem={({ item }) => (
            <AlertRow
              alert={item}
              onBuy={() => router.push(ROUTES.review(item.mint, item.symbol, 20))}
              onPress={() =>
                router.push(
                  item.type === 'morning_summary'
                    ? ROUTES.portfolio
                    : item.type === 'perp_funding'
                      ? ROUTES.perps
                      : ROUTES.token(item.mint),
                )
              }
              onSell={(percent) => router.push(ROUTES.sell(item.mint, item.symbol, percent))}
            />
          )}
          showsVerticalScrollIndicator={false}
        />
      )}
    </Screen>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center' }}>{children}</View>
}
