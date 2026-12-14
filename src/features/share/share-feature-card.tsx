import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { X } from 'lucide-react-native'
import * as Sharing from 'expo-sharing'
import { type ComponentRef, useRef, useState } from 'react'
import { Share, Switch, Text, View } from 'react-native'
import { captureRef } from 'react-native-view-shot'

import { $session } from '@/features/auth/session-store'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { usePredictMe } from '@/features/predict/data-access/use-predict'
import type { PortfolioResponse, PredictMe } from '@/shared/api/types'
import { formatChange } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { useMoney } from '@/shared/use-money'

/** The timeframe with the most settled calls that already shows an accuracy (needs 10 calls). */
function bestAccuracy(me: PredictMe | undefined) {
  const shown = (me?.accuracy ?? []).filter((a) => a.pct !== null)
  return shown.sort((a, b) => b.correct + b.wrong - (a.correct + a.wrong))[0] ?? null
}

/** The open or closed Pulse position with the best profit, or null with none in profit. */
function bestPosition(data: PortfolioResponse | undefined) {
  const best = [...(data?.positions ?? [])].sort((a, b) => b.pnlUsd - a.pnlUsd)[0]
  return best && best.pnlUsd > 0 ? best : null
}

/** S16 Share card: a card to show off today's move, best position and call record. Amounts can be hidden. */
export function ShareFeatureCard() {
  const router = useRouter()
  const wallet = useStore($session)?.user.wallet ?? null
  const portfolio = usePortfolio(wallet)
  const me = usePredictMe()
  const money = useMoney()
  const [hideAmounts, setHideAmounts] = useState(false)
  const cardRef = useRef<ComponentRef<typeof View>>(null)
  const [sharing, setSharing] = useState(false)

  const data = portfolio.data
  const move = data?.change24hUsd ?? null
  const movePct = data?.change24hPct ?? null
  const up = (move ?? 0) >= 0
  const best = bestPosition(data)
  const accuracy = bestAccuracy(me.data)
  const streak = me.data?.streak ?? 0
  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))

  const headline =
    move === null || movePct === null
      ? '—'
      : hideAmounts
        ? formatChange(movePct)
        : `${up ? '+' : '−'}${money(Math.abs(move))}`
  const toneColor = move === null ? colors.textMuted : up ? colors.up : colors.down

  const lines = [
    move !== null && movePct !== null
      ? `My portfolio moved ${hideAmounts ? formatChange(movePct) : `${up ? '+' : '−'}${money(Math.abs(move))} (${formatChange(movePct)})`} in the last 24 h.`
      : null,
    best ? `Best position: ${best.symbol} ${formatChange(best.pnlPct)}.` : null,
    accuracy ? `Prediction accuracy ${accuracy.pct}% (${accuracy.tf}-min), streak ${streak}.` : null,
    'Pulse · Data by CoinGecko',
  ].filter((l): l is string => l !== null)

  /** Shares the card as a PNG image (plan §04 #6); falls back to text when this phone can't share files. */
  async function share() {
    setSharing(true)
    try {
      if (cardRef.current && (await Sharing.isAvailableAsync())) {
        const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' })
        await Sharing.shareAsync(uri, {
          dialogTitle: 'Share your Pulse card',
          mimeType: 'image/png',
          UTI: 'public.png',
        })
        return
      }
      await Share.share({ message: lines.join('\n') })
    } catch {
      await Share.share({ message: lines.join('\n') }).catch(() => undefined)
    } finally {
      setSharing(false)
    }
  }

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>Share your card</Text>
        <AppPressable
          accessibilityLabel="Close"
          onPress={close}
          style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
        >
          <X color={colors.text} size={24} />
        </AppPressable>
      </View>

      {wallet === null ? (
        <Message title="Connect your wallet" body="Your card is built from your own holdings and calls." />
      ) : portfolio.isPending ? (
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          <PulseLoader color={colors.accent} />
        </View>
      ) : portfolio.isError || !data ? (
        <Message
          action={<TextButton label="Try again" onPress={() => void portfolio.refetch()} />}
          body="Please try again."
          title="Couldn't build your card"
        />
      ) : (
        <View style={{ flex: 1, gap: 16, justifyContent: 'space-between' }}>
          <View
            collapsable={false}
            ref={cardRef}
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.accentTint,
              borderRadius: radius.card + 6,
              borderWidth: 1,
              gap: 20,
              padding: 24,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.headline, { color: colors.accent }]}>Pulse</Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>Last 24 h</Text>
            </View>

            <View style={{ gap: 4 }}>
              <Text adjustsFontSizeToFit numberOfLines={1} style={[text.heroSerif, tabular, { color: toneColor }]}>
                {headline}
              </Text>
              {movePct !== null && !hideAmounts ? (
                <Text style={[text.body, tabular, { color: toneColor }]}>{formatChange(movePct)}</Text>
              ) : null}
            </View>

            <View style={{ gap: 12 }}>
              <CardLine
                label="Best position"
                value={best ? `${best.symbol} ${formatChange(best.pnlPct)}` : 'No position in profit yet'}
              />
              <CardLine
                label="Call accuracy"
                value={accuracy ? `${accuracy.pct}% · ${accuracy.tf} min` : 'Needs 10 calls'}
              />
              <CardLine label="Streak" value={String(streak)} />
            </View>

            <Text style={[text.micro, { color: colors.textFaint }]}>
              Pulse · Data by CoinGecko · Not financial advice
            </Text>
          </View>

          <View style={{ gap: 12 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.body, { color: colors.text }]}>Hide amounts (show % only)</Text>
              <Switch
                onValueChange={setHideAmounts}
                thumbColor={colors.text}
                trackColor={{ false: colors.surface2, true: colors.accent }}
                value={hideAmounts}
              />
            </View>
            <PrimaryButton label="Share image" loading={sharing} onPress={() => void share()} />
          </View>
        </View>
      )}
    </Screen>
  )
}

function CardLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={[text.body, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{value}</Text>
    </View>
  )
}

function Message({ action, body, title }: { action?: React.ReactNode; body: string; title: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 12 }}>
      <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>{title}</Text>
      <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>{body}</Text>
      {action}
    </View>
  )
}
