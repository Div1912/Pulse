import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { ClipboardList, Trash2 } from 'lucide-react-native'
import { ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { deleteExit } from '@/features/exits/data-access/exits-api'
import { api, ApiError } from '@/shared/api/client'
import type { OrderRow, OrdersResponse } from '@/shared/api/types'
import { formatUsd, formatUsdPrice } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { GlassSurface } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

function venueLabel(venue: OrderRow['venue']): string {
  if (venue === 'jupiter') return 'Jupiter'
  if (venue === 'phoenix') return 'Phoenix'
  return 'Pulse alert'
}

function kindLabel(kind: OrderRow['kind']): string {
  if (kind === 'limit_buy') return 'Limit buy'
  if (kind === 'limit_sell') return 'Limit sell'
  if (kind === 'tp_sl') return 'TP / SL'
  if (kind === 'trailing') return 'Trailing stop'
  return 'Perp limit'
}

/** Unified Orders Hub (T4 + C2): spot limits, TP/SL exits, trailing stops, and Phoenix open orders in one view. */
export function OrdersFeature() {
  const router = useRouter()
  const session = useStore($session)
  const client = useQueryClient()
  const token = session && !session.user.local ? session.token : null

  const query = useQuery({
    enabled: token !== null,
    queryFn: () => api<OrdersResponse>('/orders', { token: token! }),
    queryKey: ['orders-hub'],
    refetchInterval: 20_000,
    staleTime: 10_000,
  })

  const cancelPulseExit = useMutation({
    mutationFn: (mint: string) => deleteExit(token!, mint),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['orders-hub'] })
      void client.invalidateQueries({ queryKey: ['exits'] })
    },
  })

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.portfolio))
  const orders = query.data?.orders ?? []

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, marginLeft: -12, minHeight: 50 }}>
        <BackButton onPress={back} />
        <Text style={[text.title, { color: colors.text, fontSize: 22, lineHeight: 28 }]}>Open orders</Text>
      </View>

      {!token ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 10, justifyContent: 'center', paddingHorizontal: 20 }}>
          <ClipboardList color={colors.accent} size={28} />
          <Text style={[text.headline, { color: colors.text, textAlign: 'center' }]}>Sign in to view orders</Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            See your spot limits, TP/SL exits, and Phoenix perp orders in one screen.
          </Text>
          <PrimaryButton label="Sign in" onPress={() => router.push(ROUTES.start)} />
        </View>
      ) : query.isPending ? (
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          <PulseLoader color={colors.accent} />
        </View>
      ) : query.isError ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center' }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>{"Couldn't load orders"}</Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void query.refetch()} />
        </View>
      ) : orders.length === 0 ? (
        <GlassSurface radius={22} style={{ alignItems: 'center', gap: 8, marginTop: 20, padding: 24 }}>
          <ClipboardList color={colors.textMuted} size={24} />
          <Text style={[text.bodyStrong, { color: colors.text }]}>No open orders</Text>
          <Text style={[text.caption, { color: colors.textMuted, textAlign: 'center' }]}>
            Spot limits, TP/SL exits, trailing stops, and Phoenix perp orders appear here.
          </Text>
        </GlassSurface>
      ) : (
        <ScrollView
          contentContainerStyle={{ gap: 10, paddingBottom: 32, paddingTop: 6 }}
          showsVerticalScrollIndicator={false}
        >
          {orders.map((o) => (
            <GlassSurface key={o.id} radius={18} style={{ gap: 8, padding: 14 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <AppPressable
                  onPress={() =>
                    o.venue === 'phoenix'
                      ? router.push(ROUTES.perp(o.symbol))
                      : o.mint
                        ? router.push(ROUTES.token(o.mint))
                        : undefined
                  }
                  style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}
                  wrapperStyle={{ flex: 1 }}
                >
                  <Text style={[text.bodyStrong, { color: colors.text, fontSize: 15 }]}>{o.symbol}</Text>
                  <View
                    style={{
                      backgroundColor: colors.surface2,
                      borderColor: colors.hairline,
                      borderRadius: radius.pill,
                      borderWidth: 1,
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                    }}
                  >
                    <Text style={[text.micro, { color: colors.textMuted, fontFamily: fonts.semibold }]}>
                      {kindLabel(o.kind)}
                    </Text>
                  </View>
                  {o.source === 'external' ? (
                    <View
                      style={{
                        backgroundColor: colors.riskyBg,
                        borderRadius: radius.pill,
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                      }}
                    >
                      <Text style={[text.micro, { color: colors.riskyFg }]}>Made elsewhere</Text>
                    </View>
                  ) : null}
                </AppPressable>
                <Text style={[text.micro, { color: colors.textFaint }]}>{venueLabel(o.venue)}</Text>
              </View>

              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <View style={{ gap: 2 }}>
                  {o.triggerPriceUsd ? (
                    <Text style={[text.caption, tabular, { color: colors.text }]}>
                      Trigger {formatUsdPrice(String(o.triggerPriceUsd))}
                    </Text>
                  ) : null}
                  {o.tpPriceUsd || o.slPriceUsd ? (
                    <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                      {o.tpPriceUsd ? `TP ${formatUsdPrice(String(o.tpPriceUsd))}` : ''}
                      {o.tpPriceUsd && o.slPriceUsd ? ' · ' : ''}
                      {o.slPriceUsd ? `SL ${formatUsdPrice(String(o.slPriceUsd))}` : ''}
                    </Text>
                  ) : null}
                  {o.sizeUsd ? (
                    <Text style={[text.micro, tabular, { color: colors.textFaint }]}>Size {formatUsd(o.sizeUsd)}</Text>
                  ) : null}
                </View>

                {o.venue === 'pulse_alert' && o.mint ? (
                  <AppPressable
                    accessibilityLabel="Cancel exit alert"
                    onPress={() => cancelPulseExit.mutate(o.mint!)}
                    style={{
                      alignItems: 'center',
                      backgroundColor: colors.dangerBg,
                      borderRadius: 10,
                      flexDirection: 'row',
                      gap: 5,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                    }}
                  >
                    <Trash2 color={colors.dangerFg} size={13} />
                    <Text style={[text.micro, { color: colors.dangerFg, fontFamily: fonts.semibold }]}>Cancel</Text>
                  </AppPressable>
                ) : o.venue === 'phoenix' ? (
                  <TextButton label="Manage" onPress={() => router.push(ROUTES.perp(o.symbol))} />
                ) : o.mint ? (
                  <TextButton label="View" onPress={() => router.push(ROUTES.token(o.mint!))} />
                ) : null}
              </View>
            </GlassSurface>
          ))}
        </ScrollView>
      )}
    </Screen>
  )
}
