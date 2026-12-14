import { useState } from 'react'
import { FlatList, Text, TextInput, View } from 'react-native'

import { usePulseMarkets } from '@/features/predict/data-access/pulse-api'
import { closesIn } from '@/features/predict/ui/predict-ui-global'
import { isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import type { PulseMarketView, PulsePositionView } from '@/shared/api/types'
import { formatUsd } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { GlassModal } from '@/shared/ui/glass-modal'
import { useGuestGate } from '@/shared/ui/guest-gate'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'

const PHASE: Record<PulseMarketView['phase'], string> = {
  disputed: 'Under dispute',
  locked: 'Running',
  open: 'Open',
  resolved: 'Settled',
  settling: 'Settling',
  voided: 'Refunded',
}

/** Pulse Exclusive: pools only Pulse runs (meme battles, community calls). Winners share the losing pool. */
export function PredictFeaturePulse() {
  const { markets, positions, settle, signedIn, stake } = usePulseMarkets()
  const { gate, open: openGate } = useGuestGate()
  const [pick, setPick] = useState<{ market: PulseMarketView; outcome: number } | null>(null)
  const data = markets.data
  const devnet = data?.cluster === 'devnet'
  const mine = (positions.data?.positions ?? []).filter((p) => p.state !== 'paid')

  if (markets.isPending)
    return (
      <View style={{ alignItems: 'center', marginTop: 24 }}>
        <PulseLoader color={colors.accent} />
      </View>
    )
  if (!data?.live || data.markets.length === 0) {
    return (
      <Text style={[text.body, { color: colors.textMuted, marginTop: 24, textAlign: 'center' }]}>
        {markets.error instanceof ApiError
          ? markets.error.message
          : !data?.live
            ? 'Pulse Exclusive markets are not live yet.'
            : 'No Pulse markets right now. New battles open every hour.'}
      </Text>
    )
  }

  return (
    <>
      <FlatList
        contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
        data={data.markets}
        keyExtractor={(m) => m.id}
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            {devnet ? (
              <Text style={[text.caption, { color: colors.accent }]}>
                Devnet test markets · test USDC, no real money
              </Text>
            ) : null}
            {mine.map((p) => (
              <MyPosition
                busy={settle.isPending}
                key={`${p.marketId}:${p.outcome}`}
                onSettle={() => settle.mutate({ marketId: p.marketId, outcome: p.outcome })}
                position={p}
              />
            ))}
          </View>
        }
        renderItem={({ item }) => (
          <MarketCard
            market={item}
            onPick={(outcome) => (signedIn ? setPick({ market: item, outcome }) : openGate())}
          />
        )}
        showsVerticalScrollIndicator={false}
      />
      {pick ? (
        <StakeSheet
          key={`${pick.market.id}:${pick.outcome}`}
          market={pick.market}
          onClose={() => setPick(null)}
          onStake={(amountUsd) => stake.mutateAsync({ amountUsd, marketId: pick.market.id, outcome: pick.outcome })}
          outcome={pick.outcome}
        />
      ) : null}
      {gate}
    </>
  )
}

function MarketCard({ market, onPick }: { market: PulseMarketView; onPick: (outcome: number) => void }) {
  const open = market.phase === 'open'
  const when =
    market.phase === 'open'
      ? closesIn(market.lockTs * 1000)
      : market.phase === 'locked'
        ? closesIn(market.endTs * 1000)?.replace('Closes', 'Ends')
        : null
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 12, padding: 16 }}>
      <View style={{ gap: 2 }}>
        <Text style={[text.bodyStrong, { color: colors.text }]}>{market.question}</Text>
        <Text style={[text.caption, { color: open ? colors.accent : colors.textMuted }]}>
          {[PHASE[market.phase], when, `${formatUsd(market.totalUsd)} pool`].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {market.outcomes.map((o) => {
        const won = market.winner === o.index
        return (
          <AppPressable
            accessibilityLabel={`Back ${o.label}`}
            disabled={!open}
            key={o.index}
            onPress={() => onPick(o.index)}
            style={{
              backgroundColor: colors.surface2,
              borderColor: won ? colors.up : 'transparent',
              borderRadius: radius.chip,
              borderWidth: 1,
              gap: 6,
              padding: 12,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.label, { color: colors.text }]}>{won ? `${o.label} ✓` : o.label}</Text>
              <Text style={[text.label, tabular, { color: colors.textMuted }]}>
                {o.payoutPerDollar === null ? 'No stakes yet' : `${o.payoutPerDollar.toFixed(2)}x`}
              </Text>
            </View>
            <View style={{ backgroundColor: colors.bg, borderRadius: 3, height: 4, overflow: 'hidden' }}>
              <View style={{ backgroundColor: colors.accent, height: 4, width: `${Math.round(o.share * 100)}%` }} />
            </View>
          </AppPressable>
        )
      })}
    </View>
  )
}

const AMOUNTS: readonly Choice<number>[] = [1, 5, 10, 25].map((n) => ({ id: String(n), label: `$${n}`, value: n }))

function StakeSheet({
  market,
  onClose,
  onStake,
  outcome,
}: {
  market: PulseMarketView
  onClose: () => void
  onStake: (amountUsd: number) => Promise<unknown>
  outcome: number
}) {
  const [preset, setPreset] = useState(5)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const o = market.outcomes[outcome]
  const typed = custom.trim() === '' ? null : Number(custom)
  const amount = typed ?? preset
  const ok = Number.isFinite(amount) && amount > 0
  // Payout if it wins, if nobody else stakes after you: your share of (pool + you) after the fee.
  const fee = market.feeBps / 10_000
  const mine = (o?.totalUsd ?? 0) + amount
  const losing = market.totalUsd - (o?.totalUsd ?? 0)
  const estimate = ok && o ? amount + (amount / mine) * losing * (1 - fee) : null

  async function go() {
    setBusy(true)
    setError(null)
    try {
      await onStake(amount)
      onClose()
    } catch (e) {
      if (isWalletCancel(e)) return
      setError(e instanceof ApiError ? e.message : 'Could not stake. Check your balance and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassModal onClose={onClose} visible>
      <View style={{ gap: 14 }}>
        <View style={{ gap: 4 }}>
          <Text style={[text.title, { color: colors.text }]}>{`Back ${o?.label ?? ''}`}</Text>
          <Text numberOfLines={2} style={[text.body, { color: colors.textMuted }]}>
            {market.question}
          </Text>
        </View>
        <ChoiceChips
          choices={AMOUNTS}
          onChange={(v) => {
            setCustom('')
            setPreset(v)
          }}
          value={typed === null ? preset : -1}
        />
        <TextInput
          accessibilityLabel="Custom stake in dollars"
          keyboardType="decimal-pad"
          onChangeText={(v) => setCustom(v.replace(',', '.').replace(/[^0-9.]/g, ''))}
          placeholder="Or type an amount"
          placeholderTextColor={colors.textFaint}
          style={[
            text.body,
            {
              backgroundColor: colors.surface2,
              borderRadius: radius.button,
              color: colors.text,
              height: 48,
              paddingHorizontal: 14,
            },
          ]}
          value={custom}
        />
        <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
          {estimate === null
            ? ' '
            : `If ${o?.label} wins: about ${formatUsd(estimate)} at today's pool. It changes as others join; losing pays nothing.`}
        </Text>
        {error ? <Text style={[text.body, { color: colors.dangerFg }]}>{error}</Text> : null}
        <PrimaryButton
          disabled={!ok}
          label={`Stake ${formatUsd(ok ? amount : 0)}`}
          loading={busy}
          onPress={() => void go()}
        />
      </View>
    </GlassModal>
  )
}

const STATE: Record<PulsePositionView['state'], string> = {
  lost: 'Lost',
  open: 'If it wins',
  paid: 'Paid',
  refund: 'Refund ready',
  won: 'Won',
}

function MyPosition({
  busy,
  onSettle,
  position,
}: {
  busy: boolean
  onSettle: () => void
  position: PulsePositionView
}) {
  const action = position.state === 'won' ? 'Claim' : position.state === 'refund' ? 'Refund' : null
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderRadius: radius.card,
        flexDirection: 'row',
        gap: 12,
        padding: 14,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
          {`${position.outcomeLabel} · ${formatUsd(position.stakeUsd)}`}
        </Text>
        <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
          {`${STATE[position.state]}${position.state === 'lost' ? '' : ` ${formatUsd(position.amountUsd)}`} · ${position.question}`}
        </Text>
      </View>
      {action ? (
        <SecondaryButton
          disabled={busy}
          label={action}
          onPress={onSettle}
          style={{ height: 40, paddingHorizontal: 14 }}
        />
      ) : null}
    </View>
  )
}
