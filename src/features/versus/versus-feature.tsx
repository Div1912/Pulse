import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { ChevronDown, ChevronUp, FlaskConical, X } from 'lucide-react-native'
import { useState } from 'react'
import { ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { requestKey, versusApi, VersusError, versusSandboxEnabled } from '@/features/versus/versus-api'
import type { VersusQuote, VersusReceipt, VersusSession, VersusSymbol } from '@/shared/api/types'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { ChoiceChips } from '@/shared/ui/choice-chips'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

const SYMBOLS: VersusSymbol[] = ['SOL', 'ETH', 'BTC']
const MARGINS = [20, 50, 100, 250]
const LEVERAGES = [1, 2, 3, 5]
const SCENARIO_CHOICES = [
  { id: 'success', label: 'Success', value: 'success' },
  { id: 'low_depth', label: 'Low depth', value: 'low_depth' },
  { id: 'guard_bound', label: 'Guard bound', value: 'guard_bound' },
] as const

const usd = (v: number, digits = 2) =>
  `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`
const price = (v: number) => usd(v, v >= 1000 ? 2 : v >= 1 ? 3 : 6)
const units = (v: number) => Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 6 })
const ratio = (v: number) => v.toPrecision(6)
const short = (s: string) => (s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-6)}` : s)

function messageOf(error: unknown) {
  return error instanceof VersusError || error instanceof Error ? error.message : 'Something went wrong.'
}

function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 26 }}>
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.caption, tabular, { color: tone ?? colors.text }]}>{value}</Text>
    </View>
  )
}

function Hairline() {
  return <View style={{ backgroundColor: colors.hairline, height: 1, marginVertical: 6 }} />
}

/** Always-visible label: this screen runs in a local VM with test funds. */
function SandboxBanner() {
  return (
    <View
      accessibilityRole="text"
      style={{
        backgroundColor: colors.riskyBg,
        borderColor: 'rgba(242,193,78,0.32)',
        borderRadius: 12,
        borderWidth: 1,
        gap: 2,
        marginBottom: 12,
        paddingHorizontal: 12,
        paddingVertical: 8,
      }}
    >
      <Text style={[text.label, { color: colors.riskyFg }]}>TEST FUNDS · LOCAL VM</Text>
      <Text style={[text.caption, { color: colors.riskyFg }]}>
        Real Phoenix programs on the demo laptop with fake USDC. Nothing here touches mainnet or your wallet.
      </Text>
    </View>
  )
}

function StatusPill({ status }: { status: VersusReceipt['status'] }) {
  const [bg, fg, label] =
    status === 'pass'
      ? [colors.safeBg, colors.safeFg, 'GUARD PASS · both legs committed']
      : status === 'rejected'
        ? [colors.dangerBg, colors.dangerFg, 'GUARD REJECTED · both legs reverted']
        : [colors.riskyBg, colors.riskyFg, 'FAILED · both legs reverted']
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: bg,
        borderRadius: radius.pill,
        paddingHorizontal: 10,
        paddingVertical: 4,
      }}
    >
      <Text style={[text.micro, { color: fg }]}>{label}</Text>
    </View>
  )
}

function QuoteCard({ quote }: { quote: VersusQuote }) {
  const [a, b] = quote.legs
  const open = quote.operation === 'open'
  return (
    <GroupCard style={{ gap: 2, padding: 16 }}>
      <Text style={[text.headline, { color: colors.text }]}>
        {open
          ? `Long ${quote.longSymbol} / Short ${quote.shortSymbol}`
          : `Close ${quote.longSymbol} / ${quote.shortSymbol}`}
      </Text>
      <Text style={[text.caption, { color: colors.textFaint }]}>{quote.priceSource}</Text>
      <Hairline />
      {[a, b].map((leg) => (
        <View key={leg.symbol} style={{ gap: 0 }}>
          <Row
            label={`${leg.side === 'buy' ? 'Buy' : 'Sell'} ${units(leg.units)} ${leg.symbol}`}
            value={`~${price(leg.expectedAvgPriceUsd)} · ${usd(leg.expectedNotionalUsd)}`}
          />
          <Row
            label={`  Worst price (${leg.side === 'buy' ? 'ceiling' : 'floor'})`}
            tone={colors.textMuted}
            value={price(leg.limitPriceUsd)}
          />
        </View>
      ))}
      <Hairline />
      <Row label="Expected price ratio" value={ratio(quote.expectedRatio)} />
      <Row
        label={open ? 'Ratio must stay at or below' : 'Ratio must stay at or above'}
        value={ratio(quote.ratioBound)}
      />
      {open ? (
        <Row label="Dollar gap (cap)" value={`${usd(quote.expectedResidualUsd)} (${usd(quote.residualCapUsd)})`} />
      ) : null}
      <Row label="Est. fees" value={usd(a.estimatedFeeUsd + b.estimatedFeeUsd, 4)} />
      <Row
        label="One local transaction"
        value={`~${Math.round(quote.simulatedComputeUnits / 1000)}k CU · ${quote.txBytes} B`}
      />
      <Text style={[text.micro, { color: colors.textFaint, marginTop: 6 }]}>
        {quote.feesNote} Limits are checked on what actually fills, not on mark prices. This is not a promise of profit,
        hedging or a maximum loss.
      </Text>
    </GroupCard>
  )
}

function ReceiptCard({ receipt }: { receipt: VersusReceipt }) {
  const [details, setDetails] = useState(false)
  return (
    <GroupCard style={{ gap: 4, padding: 16 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.headline, { color: colors.text }]}>
          {receipt.kind === 'open' ? 'Open receipt' : 'Close receipt'}
        </Text>
        <Text style={[text.micro, { color: colors.textFaint }]}>{receipt.scenario.replace('_', ' ')}</Text>
      </View>
      <StatusPill status={receipt.status} />
      {receipt.errorName ? (
        <Text style={[text.caption, { color: receipt.status === 'rejected' ? colors.dangerFg : colors.riskyFg }]}>
          {receipt.errorCode ? `${receipt.errorName} (${receipt.errorCode})` : receipt.errorName}
        </Text>
      ) : null}
      <Hairline />
      {receipt.fills.length ? (
        receipt.fills.map((f) => (
          <Row
            key={f.leg}
            label={`${f.side === 'buy' ? 'Bought' : 'Sold'} ${units(f.units)} ${f.symbol}`}
            value={`${price(f.avgPriceUsd)} · ${usd(f.notionalUsd)}`}
          />
        ))
      ) : (
        <Text style={[text.caption, { color: colors.textMuted }]}>No leg filled.</Text>
      )}
      {receipt.status !== 'pass' && receipt.fills.length ? (
        <Text style={[text.micro, { color: colors.textFaint }]}>
          Fills above happened inside the transaction and were rolled back with it.
        </Text>
      ) : null}
      {receipt.executedRatio !== null ? <Row label="Executed ratio" value={ratio(receipt.executedRatio)} /> : null}
      <Hairline />
      {receipt.before.map((b, i) => {
        const after = receipt.after[i]
        return (
          <Row
            key={b.symbol}
            label={`${b.symbol} position (sub ${b.subaccount})`}
            value={`${b.units} → ${after?.units ?? '?'}`}
          />
        )
      })}
      <Row
        label="No single leg left behind"
        tone={receipt.status === 'pass' || receipt.positionsUnchanged ? colors.safeFg : colors.dangerFg}
        value={receipt.status === 'pass' ? 'both legs moved' : receipt.positionsUnchanged ? 'unchanged' : 'CHECK'}
      />
      {receipt.status === 'pass' ? (
        <Row
          label="Taker fees (actual)"
          value={
            receipt.takerFeesUsd.every((f) => f !== null)
              ? usd(
                  receipt.takerFeesUsd.reduce<number>((sum, f) => sum + (f ?? 0), 0),
                  4,
                )
              : 'not readable'
          }
        />
      ) : null}
      <Row label="Collateral change" value={usd(receipt.collateralChangeUsd, 4)} />
      <Row label="Compute · size" value={`${receipt.computeUnits.toLocaleString('en-US')} CU · ${receipt.txBytes} B`} />
      <AppPressable
        accessibilityLabel="Transaction details"
        onPress={() => setDetails((d) => !d)}
        style={{ alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 36 }}
      >
        {details ? (
          <ChevronUp color={colors.textMuted} size={16} />
        ) : (
          <ChevronDown color={colors.textMuted} size={16} />
        )}
        <Text style={[text.caption, { color: colors.textMuted }]}>Details</Text>
      </AppPressable>
      {details ? (
        <View style={{ gap: 2 }}>
          <Row label="Local signature" value={short(receipt.signature)} />
          <Row label="Run" value={receipt.runId} />
          <Row label="Guard program" value={short(receipt.guardProgram)} />
          <Row label="Guard sha256" value={short(receipt.guardSha256)} />
          <Row label="Fixture" value={short(receipt.fixtureHash)} />
          <Row label="Nonce · expiry slot" value={`${receipt.nonce} · ${receipt.expirySlot}`} />
          <Text style={[text.micro, { color: colors.textFaint }]}>{receipt.localOnlyNote}</Text>
          <ScrollView horizontal style={{ marginTop: 6 }}>
            <Text style={[text.micro, { color: colors.textMuted, fontFamily: 'monospace' }]}>
              {receipt.logs.filter((l) => !l.includes('consumed') || l.includes('63rj')).join('\n')}
            </Text>
          </ScrollView>
        </View>
      ) : null}
    </GroupCard>
  )
}

function OpenPairCard({ session }: { session: VersusSession }) {
  const pair = session.openPair
  if (!pair) return null
  const pnl = (session.live ?? []).reduce((sum, l) => sum + l.unrealizedPnlUsd, 0)
  return (
    <GroupCard style={{ gap: 2, padding: 16 }}>
      <Text
        style={[text.headline, { color: colors.text }]}
      >{`Open: long ${pair.longSymbol} / short ${pair.shortSymbol}`}</Text>
      {(session.live ?? []).map((l) => (
        <Row
          key={l.symbol}
          label={`${l.baseLots >= 0 ? 'Long' : 'Short'} ${units(l.units)} ${l.symbol}`}
          tone={l.unrealizedPnlUsd >= 0 ? colors.up : colors.down}
          value={usd(l.unrealizedPnlUsd)}
        />
      ))}
      <Hairline />
      <Row label="Pair P&L (unrealized)" tone={pnl >= 0 ? colors.up : colors.down} value={usd(pnl)} />
      <Row label="Entry ratio" value={ratio(pair.entryRatio)} />
      <Text style={[text.micro, { color: colors.textFaint }]}>
        {session.pricesControlled
          ? 'Prices were moved by the Sandbox (controlled fixture change), not by the market.'
          : 'Fixture prices, not market prices.'}
      </Text>
    </GroupCard>
  )
}

export function VersusFeature() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const token = useStore($session)?.token ?? null
  const [long, setLong] = useState<VersusSymbol>('SOL')
  const [shortSym, setShortSym] = useState<VersusSymbol>('ETH')
  const [margin, setMargin] = useState(50)
  const [leverage, setLeverage] = useState(2)
  const [quote, setQuote] = useState<VersusQuote | null>(null)
  const [receipt, setReceipt] = useState<VersusReceipt | null>(null)
  const [error, setError] = useState<string | null>(null)

  const session = useQuery({
    enabled: versusSandboxEnabled,
    queryFn: () => versusApi.session(token),
    queryKey: ['versus', 'session', token],
    retry: false,
    staleTime: Infinity,
  })
  const id = session.data?.sessionId ?? ''
  const state = useQuery({
    enabled: id.length > 0,
    queryFn: () => versusApi.state(token, id),
    queryKey: ['versus', 'state', id],
  })
  const view = state.data ?? session.data
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['versus', 'state', id] })

  const preview = useMutation({
    mutationFn: () =>
      view?.openPair
        ? versusApi.previewClose(token, id)
        : versusApi.previewOpen(token, id, { leverage, long, marginUsd: margin, short: shortSym }),
    onError: (e) => setError(messageOf(e)),
    onMutate: () => setError(null),
    onSuccess: (r) => setQuote(r.quote),
  })

  const approve = useMutation({
    mutationFn: (q: VersusQuote) =>
      q.operation === 'open'
        ? versusApi.open(token, id, q.quoteId, requestKey())
        : versusApi.close(token, id, q.quoteId, requestKey()),
    onError: (e) => {
      setError(messageOf(e))
      setQuote(null)
    },
    onMutate: () => setError(null),
    onSuccess: (r) => {
      setReceipt(r.receipt)
      setQuote(null)
      void refresh()
    },
  })

  const scenario = useMutation({
    mutationFn: (s: string) => versusApi.scenario(token, id, s),
    onError: (e) => setError(messageOf(e)),
    onSuccess: (s) => {
      setQuote(null)
      queryClient.setQueryData(['versus', 'state', id], s)
    },
  })

  const reset = useMutation({
    mutationFn: () => versusApi.reset(token, id),
    onError: (e) => setError(messageOf(e)),
    onSuccess: (s) => {
      setQuote(null)
      setReceipt(null)
      queryClient.setQueryData(['versus', 'state', id], s)
    },
  })

  const header = (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
        <Text style={[text.headline, { color: colors.text }]}>Versus</Text>
        <View
          style={{
            backgroundColor: colors.riskyBg,
            borderRadius: radius.pill,
            paddingHorizontal: 8,
            paddingVertical: 3,
          }}
        >
          <Text style={[text.micro, { color: colors.riskyFg }]}>SANDBOX</Text>
        </View>
      </View>
      <AppPressable
        accessibilityLabel="Close"
        onPress={() => (router.canGoBack() ? router.back() : undefined)}
        style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
      >
        <X color={colors.text} size={24} />
      </AppPressable>
    </View>
  )

  if (!versusSandboxEnabled) {
    return (
      <Screen>
        {header}
        <Text style={[text.body, { color: colors.textMuted }]}>
          The Versus Sandbox is only in internal demo builds.
        </Text>
      </Screen>
    )
  }

  const busy = preview.isPending || approve.isPending || scenario.isPending || reset.isPending
  const pairOpen = Boolean(view?.openPair)
  const symbolChoices = SYMBOLS.map((s) => ({ id: s, label: s, value: s }))

  return (
    <Screen>
      {header}
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <SandboxBanner />
        <Text style={[text.body, { color: colors.textMuted }]}>
          Trade which asset beats the other, not which way the market goes. Both legs go out in one transaction, and the
          Spread Guard checks what actually filled before anything can stick.
        </Text>

        {session.isPending ? (
          <View style={{ alignItems: 'center', paddingVertical: 24 }}>
            <PulseLoader color={colors.accent} />
            <Text style={[text.caption, { color: colors.textMuted, marginTop: 8 }]}>Starting a local VM…</Text>
          </View>
        ) : session.error ? (
          <GroupCard style={{ gap: 8, padding: 16 }}>
            <Text style={[text.bodyStrong, { color: colors.text }]}>Sandbox unavailable</Text>
            <Text style={[text.caption, { color: colors.textMuted }]}>{messageOf(session.error)}</Text>
            <SecondaryButton label="Try again" onPress={() => void session.refetch()} />
          </GroupCard>
        ) : view ? (
          <>
            {view.openPair ? (
              <OpenPairCard session={view} />
            ) : (
              <GroupCard style={{ gap: 10, padding: 16 }}>
                <Text style={[text.label, { color: colors.textMuted }]}>Long (you think it wins)</Text>
                <ChoiceChips
                  choices={symbolChoices}
                  onChange={(v) => {
                    setLong(v)
                    if (v === shortSym) setShortSym(SYMBOLS.find((s) => s !== v) ?? 'ETH')
                    setQuote(null)
                  }}
                  value={long}
                />
                <Text style={[text.label, { color: colors.textMuted }]}>Short (you think it loses)</Text>
                <ChoiceChips
                  choices={symbolChoices.filter((c) => c.value !== long)}
                  onChange={(v) => {
                    setShortSym(v)
                    setQuote(null)
                  }}
                  value={shortSym}
                />
                <Text style={[text.label, { color: colors.textMuted }]}>Margin per leg (test USDC)</Text>
                <ChoiceChips
                  choices={MARGINS.map((m) => ({ id: String(m), label: `$${m}`, value: m }))}
                  onChange={(v) => {
                    setMargin(v)
                    setQuote(null)
                  }}
                  value={margin}
                />
                <Text style={[text.label, { color: colors.textMuted }]}>Leverage</Text>
                <ChoiceChips
                  choices={LEVERAGES.map((l) => ({ id: String(l), label: `${l}x`, value: l }))}
                  onChange={(v) => {
                    setLeverage(v)
                    setQuote(null)
                  }}
                  value={leverage}
                />
              </GroupCard>
            )}

            {quote ? (
              <>
                <QuoteCard quote={quote} />
                <PrimaryButton
                  disabled={busy}
                  label={
                    quote.operation === 'open' ? 'Approve demo intent · open both' : 'Approve demo intent · close both'
                  }
                  loading={approve.isPending}
                  onPress={() => approve.mutate(quote)}
                />
                <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
                  Signs with a disposable local key inside the Sandbox. Not your wallet, not Seed Vault.
                </Text>
                <TextButton disabled={busy} label="Cancel" onPress={() => setQuote(null)} />
              </>
            ) : (
              <PrimaryButton
                disabled={busy}
                label={pairOpen ? 'Preview close' : 'Preview pair'}
                loading={preview.isPending}
                onPress={() => preview.mutate()}
              />
            )}

            {error ? (
              <Text style={[text.caption, { color: colors.dangerFg, textAlign: 'center' }]}>{error}</Text>
            ) : null}

            {receipt ? <ReceiptCard receipt={receipt} /> : null}

            <GroupCard style={{ gap: 10, padding: 16 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                <FlaskConical color={colors.textMuted} size={14} />
                <Text style={[text.label, { color: colors.textMuted }]}>Next transaction scenario</Text>
              </View>
              <ChoiceChips choices={SCENARIO_CHOICES} onChange={(v) => scenario.mutate(v)} value={view.scenario} />
              <Text style={[text.micro, { color: colors.textFaint }]}>
                Low depth pulls all liquidity from the second market, so the second order cannot fill. Guard bound sets
                the spread limit 1% tighter than what can fill, so both legs run and the Guard rejects.
              </Text>
              {pairOpen ? (
                <TextButton
                  disabled={busy}
                  label="Move prices (controlled: long +2%, short −1%)"
                  onPress={() => scenario.mutate('move_prices')}
                />
              ) : null}
              <TextButton disabled={busy} label="Reset this Sandbox session" onPress={() => reset.mutate()} />
              <Text style={[text.micro, { color: colors.textFaint }]}>
                {`Session ${short(view.sessionId)} · ${view.receipts} receipts · local key ${short(view.wallet)}`}
              </Text>
            </GroupCard>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  )
}
