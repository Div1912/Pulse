import { useStore } from '@nanostores/react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { ArrowDown, ArrowUp } from 'lucide-react-native'
import * as Haptics from 'expo-haptics'
import { useEffect, useState } from 'react'
import { Alert, ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { usePredict, useCountdown, usePredictCandles } from '@/features/predict/data-access/use-predict'
import { CandleChart, LiveStatus } from '@/features/predict/ui/predict-ui-candles'
import { ApiError } from '@/shared/api/client'
import type { PredictCall, PredictTf } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { TextButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { GLASS_EDGE, glass, GlassFill } from '@/shared/ui/glass'
import { useGuestGate } from '@/shared/ui/guest-gate'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

const TIMEFRAMES: readonly Choice<PredictTf>[] = [
  { id: '1', label: '1 min', value: 1 },
  { id: '5', label: '5 min', value: 5 },
  { id: '10', label: '10 min', value: 10 },
]

const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/** S11 Prediction screen: call whether the next candle closes above or below its open. Points only. */
export function PredictFeatureScreen({ mint, symbol }: { mint: string; symbol: string }) {
  const router = useRouter()
  const client = useQueryClient()
  const session = useStore($session)
  const [tf, setTf] = useState<PredictTf>(5)
  const { call, me, signedIn, state } = usePredict(mint, tf)
  const candles = usePredictCandles(mint, tf)
  const { gate, open: openGate } = useGuestGate()
  const countdown = useCountdown(state.data, state.dataUpdatedAt)

  // When the candle we were counting to has opened, ask the server for the next one.
  const opened = state.data !== undefined && countdown.opensInMs <= 0
  useEffect(() => {
    if (opened) void client.invalidateQueries({ queryKey: ['predict-state', mint, tf] })
  }, [opened, client, mint, tf])

  const data = state.data
  const locked = data !== undefined && countdown.lockInMs <= 0
  const mine = data?.myCall ?? null
  const accuracy = me.data?.accuracy.find((a) => a.tf === tf)

  function choose(direction: 'up' | 'down') {
    if (!signedIn || !session) return openGate()
    call.mutate(direction, {
      onError: (error) =>
        Alert.alert("Couldn't make the call", error instanceof ApiError ? error.message : 'Please try again.'),
      onSuccess: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
    })
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.token(mint)))

  return (
    <Screen>
      {gate}
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginLeft: -12 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
          <BackButton onPress={back} />
          <Text style={[text.headline, { color: colors.text }]}>Predict {symbol}</Text>
        </View>
        {me.data ? (
          <Text style={[text.label, tabular, { color: colors.textMuted }]}>
            Streak {me.data.streak} · {me.data.points} pts
          </Text>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={{ gap: 18, paddingBottom: 16, paddingTop: 12 }}
        showsVerticalScrollIndicator={false}
      >
        <ChoiceChips choices={TIMEFRAMES} onChange={setTf} value={tf} />

        <View style={{ gap: 8 }}>
          {candles.data && candles.data.candles.length > 0 && data ? (
            <>
              <CandleChart
                candles={candles.data.candles}
                myCall={mine?.direction ?? null}
                nextOpenMs={data.candleOpen}
                tf={tf}
              />
              <LiveStatus updatedAt={candles.dataUpdatedAt} />
            </>
          ) : (
            <View style={{ height: 230, justifyContent: 'center' }}>
              <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
                {candles.isError
                  ? 'Candles are not available right now.'
                  : candles.data
                    ? 'No trades in this range yet.'
                    : 'Loading candles…'}
              </Text>
            </View>
          )}
        </View>

        {state.isPending ? (
          <View style={{ alignItems: 'center', paddingVertical: 16 }}>
            <PulseLoader color={colors.accent} />
          </View>
        ) : state.isError || !data ? (
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Text style={[text.bodyStrong, { color: colors.text }]}>{"Couldn't load this token"}</Text>
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
              {state.error instanceof ApiError ? state.error.message : 'Please try again.'}
            </Text>
            <TextButton label="Try again" onPress={() => void state.refetch()} />
          </View>
        ) : !data.eligible ? (
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {data.reason ?? 'This token is not open for calls.'}
          </Text>
        ) : (
          <>
            <View style={{ gap: 4 }}>
              <Text style={[text.caption, { color: colors.textMuted }]}>Next {tf}-min candle</Text>
              <Text style={[text.titleXl, tabular, { color: colors.text }]}>
                {mine
                  ? `Starts in ${clock(countdown.opensInMs)}`
                  : locked
                    ? 'Closed'
                    : `Call in ${clock(countdown.lockInMs)}`}
              </Text>
              <Text style={[text.caption, { color: colors.textFaint }]}>
                {mine
                  ? `Candle opens at ${hhmm(data.candleOpen)}`
                  : locked
                    ? `Calls close 10 s before the candle. Next one in ${clock(countdown.opensInMs)}.`
                    : `Opens at ${hhmm(data.candleOpen)}. Calls close 10 s before.`}
              </Text>
            </View>

            {data.buyersPct !== null ? (
              <Text style={[text.body, tabular, { color: colors.textMuted }]}>
                Momentum: buyers {data.buyersPct}% (last 5 min)
              </Text>
            ) : null}

            {mine ? (
              <MyCall call={mine} />
            ) : (
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <CallButton
                  disabled={locked || call.isPending}
                  icon={<ArrowUp color={colors.accentInk} size={22} strokeWidth={2.5} />}
                  label="UP"
                  onPress={() => choose('up')}
                  style={{ backgroundColor: colors.accent }}
                  textColor={colors.accentInk}
                />
                <CallButton
                  disabled={locked || call.isPending}
                  icon={<ArrowDown color={colors.dangerFg} size={22} strokeWidth={2.5} />}
                  label="DOWN"
                  onPress={() => choose('down')}
                  style={{ backgroundColor: colors.dangerBg }}
                  textColor={colors.dangerFg}
                />
              </View>
            )}
          </>
        )}

        <View
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.hairline,
            borderRadius: 16,
            borderWidth: 1,
            gap: 8,
            padding: 14,
          }}
        >
          <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
            {!signedIn
              ? 'Sign in to make calls and track accuracy.'
              : accuracy?.pct != null
                ? `${tf}m accuracy · ${accuracy.pct}% (${accuracy.correct + accuracy.wrong} calls)`
                : `Accuracy unlocks after 10 calls (${accuracy ? accuracy.correct + accuracy.wrong : 0}/10)`}
          </Text>
          {me.data ? (
            <View
              style={{
                borderTopColor: colors.hairline,
                borderTopWidth: 1,
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingTop: 8,
              }}
            >
              <Text style={[text.caption, { color: colors.textMuted }]}>Weekly rank (Seeker)</Text>
              <Text style={[text.label, tabular, { color: colors.text }]}>
                {!me.data.isSeeker
                  ? 'Requires Genesis Token or .skr'
                  : me.data.seekerRank === null
                    ? 'Unranked'
                    : `#${me.data.seekerRank}`}
              </Text>
            </View>
          ) : null}
        </View>
        <TextButton label={`Trade ${symbol}`} onPress={() => router.push(ROUTES.token(mint))} />
      </ScrollView>
    </Screen>
  )
}

function MyCall({ call }: { call: PredictCall }) {
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 4, padding: 16 }}>
      <Text style={[text.bodyStrong, { color: colors.text }]}>
        You called {call.direction.toUpperCase()} for the {hhmm(call.candleOpen)} candle
      </Text>
      <Text style={[text.caption, { color: colors.textMuted }]}>
        We settle it about a minute after the candle closes.
      </Text>
    </View>
  )
}

function CallButton({
  disabled,
  icon,
  label,
  onPress,
  style,
  textColor,
}: {
  disabled: boolean
  icon: React.ReactNode
  label: string
  onPress: () => void
  style: { backgroundColor: string }
  textColor: string
}) {
  return (
    <AppPressable
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[
        {
          alignItems: 'center',
          borderColor: GLASS_EDGE,
          borderRadius: radius.button,
          borderWidth: 1,
          flexDirection: 'row',
          gap: 8,
          height: 64,
          justifyContent: 'center',
          opacity: disabled ? 0.4 : 1,
          overflow: 'hidden',
        },
        glass.shadow,
        style,
      ]}
      // flex belongs on the Pressable wrapper: AppPressable puts `style` on an inner view.
      wrapperStyle={{ flex: 1 }}
    >
      <GlassFill blur strength={0.24} />
      {icon}
      <Text style={[text.button, { color: textColor, fontSize: 18 }]}>{label}</Text>
    </AppPressable>
  )
}
