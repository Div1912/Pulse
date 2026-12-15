import { FlashList } from '@shopify/flash-list'
import { useRouter } from 'expo-router'
import { Bell, BellRing, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react-native'
import { useState } from 'react'
import { Text, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

import { useAlerts } from '@/features/alerts/data-access/use-alerts'
import { usePriceAlerts } from '@/features/alerts/data-access/use-price-alerts'
import { AlertRow } from '@/features/alerts/ui/alerts-ui-row'
import { ApiError } from '@/shared/api/client'
import { formatUsdPrice } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { AnimatedHeaderBg } from '@/shared/ui/animated-header-bg'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { ConfirmModal, type ConfirmDialogState } from '@/shared/ui/confirm-modal'
import { glass, GlassSurface } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { PulseRefresh, renderPulseRefreshScroll } from '@/shared/ui/pulse-refresh'
import { Screen } from '@/shared/ui/screen'

const ALERTS_HEADER_IMG = require('../../../assets/images/alerts-header.jpg') as number

/** T5 Alerts inbox: frosted notification cards with glowing status indicators. */
export function AlertsFeatureHome() {
  const router = useRouter()
  const { query, readAll, signedIn, turnOn } = useAlerts()
  const priceAlerts = usePriceAlerts()
  const [dialog, setDialog] = useState<ConfirmDialogState | null>(null)
  const data = query.data

  function onTurnOn() {
    turnOn.mutate(undefined, {
      onError: (error) =>
        setDialog({
          body: error instanceof ApiError ? error.message : 'Please try again.',
          confirmLabel: 'OK',
          eyebrow: 'Alerts',
          Icon: ShieldAlert,
          title: "Couldn't turn on alerts",
          tone: 'danger',
        }),
    })
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))

  return (
    <Screen>
      <AnimatedHeaderBg
        accentColor="#F86274"
        aspectRatio={1.58}
        contentPosition={{ left: '52%', top: '42%' }}
        driftRange={6}
        glowCenter={{ cx: '72%', cy: '52%' }}
        idPrefix="alerts"
        scaleRange={[1.01, 1.05]}
        source={ALERTS_HEADER_IMG}
        topScrimOpacity={0.52}
      />
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          marginLeft: -12,
          minHeight: 50,
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
          <BackButton onPress={back} />
          <Text style={[text.title, { color: colors.text, fontSize: 22, lineHeight: 28 }]}>Alerts</Text>
          {data?.enabled && data.unread > 0 ? (
            <View
              style={{
                backgroundColor: colors.accentTint,
                borderColor: 'rgba(97,238,129,0.34)',
                borderRadius: radius.pill,
                borderWidth: 1,
                paddingHorizontal: 8,
                paddingVertical: 2,
              }}
            >
              <Text style={[text.micro, tabular, { color: colors.accent, fontFamily: fonts.bold }]}>
                {data.unread} new
              </Text>
            </View>
          ) : null}
        </View>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <TextButton label="Orders" onPress={() => router.push(ROUTES.orders)} />
          <TextButton label="Watch" onPress={() => router.push(ROUTES.watch)} />
          {data?.enabled && data.unread > 0 ? <TextButton label="Mark read" onPress={() => readAll.mutate()} /> : null}
        </View>
      </View>

      {!signedIn ? (
        <Centered>
          <GlassSurface radius={24} style={{ alignItems: 'center', gap: 10, padding: 22 }}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: glass.fillQuiet,
                borderColor: glass.edge,
                borderRadius: 18,
                borderWidth: 1,
                height: 52,
                justifyContent: 'center',
                width: 52,
              }}
            >
              <BellRing color={colors.accent} size={24} />
            </View>
            <Text style={[text.headline, { color: colors.text, textAlign: 'center' }]}>Live market alerts</Text>
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
              Get notified when a coin you hold drops sharply, pool liquidity is pulled, or a smart wallet you follow
              enters.
            </Text>
            <View style={{ alignSelf: 'stretch', paddingTop: 6 }}>
              <PrimaryButton label="Sign up or sign in" onPress={() => router.push(ROUTES.start)} />
            </View>
          </GlassSurface>
        </Centered>
      ) : query.isPending ? (
        <Centered>
          <PulseLoader color={colors.accent} />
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
        <Animated.View entering={FadeInDown.duration(240)} style={{ paddingTop: 12 }}>
          <GlassSurface radius={24} style={{ gap: 12, padding: 20 }}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: colors.accentTint,
                borderColor: 'rgba(97,238,129,0.3)',
                borderRadius: 16,
                borderWidth: 1,
                height: 46,
                justifyContent: 'center',
                width: 46,
              }}
            >
              <ShieldCheck color={colors.accent} size={22} />
            </View>
            <Text style={[text.headline, { color: colors.text }]}>Know before it dumps</Text>
            <Text style={[text.body, { color: colors.textMuted }]}>
              Get an alert when a coin you hold falls 15% in 30 minutes, or when its pool liquidity drops 30% in an
              hour. Follow a smart wallet and we tell you when it buys $500 or more.
            </Text>
            <View style={{ paddingTop: 4 }}>
              <PrimaryButton label="Turn on alerts" loading={turnOn.isPending} onPress={onTurnOn} />
            </View>
          </GlassSurface>
        </Animated.View>
      ) : (
        <PulseRefresh onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
          <Animated.View entering={FadeInDown.duration(240)} style={{ flex: 1 }}>
            <FlashList
              contentContainerStyle={{ paddingBottom: 112, paddingTop: 6 }}
              data={data.alerts}
              keyExtractor={(item) => item.id}
              ListHeaderComponent={
                priceAlerts.alerts.length > 0 ? (
                  <View style={{ gap: 8, paddingBottom: 14 }}>
                    <Text style={[text.micro, { color: colors.textMuted, paddingHorizontal: 2 }]}>
                      Price alerts ({priceAlerts.alerts.filter((a) => a.enabled).length} active)
                    </Text>
                    <GlassSurface radius={18} style={{ gap: 4, padding: 12 }}>
                      {priceAlerts.alerts.map((pa, idx) => (
                        <View
                          key={pa.id}
                          style={{
                            alignItems: 'center',
                            borderTopColor: colors.hairline,
                            borderTopWidth: idx === 0 ? 0 : 1,
                            flexDirection: 'row',
                            gap: 10,
                            paddingVertical: 8,
                          }}
                        >
                          <AppPressable
                            onPress={() => (pa.mint ? router.push(ROUTES.token(pa.mint)) : undefined)}
                            style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}
                            wrapperStyle={{ flex: 1 }}
                          >
                            <Bell color={pa.enabled ? colors.accent : colors.textFaint} size={16} />
                            <View style={{ flex: 1 }}>
                              <Text
                                style={[
                                  text.bodyStrong,
                                  { color: pa.enabled ? colors.text : colors.textMuted, fontSize: 14 },
                                ]}
                              >
                                {pa.symbol}
                              </Text>
                              <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                                {pa.direction === 'move_pct'
                                  ? `±${pa.pct}% in ${pa.windowMin ?? 15}m`
                                  : `${pa.direction === 'above' ? 'Above' : 'Below'} ${formatUsdPrice(String(pa.targetPriceUsd ?? 0))}`}
                                {pa.repeat ? ' · repeat' : pa.enabled ? ' · one-shot' : ' · triggered'}
                              </Text>
                            </View>
                          </AppPressable>
                          <AppPressable
                            accessibilityLabel={pa.enabled ? 'Pause alert' : 'Enable alert'}
                            onPress={() => priceAlerts.toggle.mutate({ enabled: !pa.enabled, id: pa.id })}
                            style={{
                              backgroundColor: pa.enabled ? colors.accentTint : colors.surface2,
                              borderRadius: 8,
                              paddingHorizontal: 9,
                              paddingVertical: 5,
                            }}
                          >
                            <Text style={[text.micro, { color: pa.enabled ? colors.accent : colors.textMuted }]}>
                              {pa.enabled ? 'On' : 'Off'}
                            </Text>
                          </AppPressable>
                          <AppPressable
                            accessibilityLabel="Delete price alert"
                            onPress={() => priceAlerts.remove.mutate(pa.id)}
                            style={{ padding: 6 }}
                          >
                            <Trash2 color={colors.textMuted} size={15} />
                          </AppPressable>
                        </View>
                      ))}
                    </GlassSurface>
                  </View>
                ) : null
              }
              ListEmptyComponent={
                <GlassSurface radius={24} style={{ gap: 6, marginTop: 24, padding: 24 }}>
                  <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
                    All clear this week
                  </Text>
                  <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
                    We monitor your holdings every minute and surface unusual drops, liquidity pulls, or smart wallet
                    buys here.
                  </Text>
                </GlassSurface>
              }
              ListFooterComponent={
                <Text style={[text.micro, { color: colors.textFaint, paddingTop: 14, textAlign: 'center' }]}>
                  Data by CoinGecko
                </Text>
              }
              renderItem={({ item }) => (
                <AlertRow
                  alert={item}
                  onBuy={() => router.push(ROUTES.review(item.mint, item.symbol, 20))}
                  onPress={() =>
                    router.push(
                      item.type === 'morning_summary'
                        ? ROUTES.portfolio
                        : item.type === 'transaction'
                          ? item.mint === 'PERPS'
                            ? ROUTES.perps
                            : item.mint === 'PREDICT'
                              ? ROUTES.predictHub
                              : item.mint === 'VERSUS'
                                ? ROUTES.versus
                                : ROUTES.history
                          : item.type === 'lens_outcome'
                            ? ROUTES.lensHistory
                            : item.type === 'perp_funding'
                              ? ROUTES.perps
                              : ROUTES.token(item.mint),
                    )
                  }
                  onSell={(percent) => router.push(ROUTES.sell(item.mint, item.symbol, percent))}
                />
              )}
              renderScrollComponent={renderPulseRefreshScroll}
              showsVerticalScrollIndicator={false}
            />
          </Animated.View>
        </PulseRefresh>
      )}
      <ConfirmModal onClose={() => setDialog(null)} state={dialog} />
    </Screen>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center' }}>{children}</View>
}
