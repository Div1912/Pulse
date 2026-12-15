import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FlaskConical,
} from 'lucide-react-native'
import { useState } from 'react'
import { Linking, ScrollView, Text, View } from 'react-native'

import type { VersusRange } from '@/shared/api/types'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { VersusChart } from './versus-chart'

export type VersusMode = 'live' | 'sandbox'

export interface UnifiedQuote {
  quoteId: string
  operation: 'open' | 'close'
  longSymbol: string
  shortSymbol: string
  totalCollateralUsd: number
  grossNotionalUsd: number
  leverage: number
  longNotionalUsd: number
  shortNotionalUsd: number
  expectedRatio: number
  ratioBound: number
  residualUsd: number
  slippageBps: number
  estimatedFeesUsd: number
  tightBoundTest?: boolean
  priceSource: string
}

export interface UnifiedOpenPair {
  longSymbol: string
  shortSymbol: string
  longPrice: number
  shortPrice: number
  longPnlUsd: number
  shortPnlUsd: number
  longPnlPct: number
  shortPnlPct: number
  totalCollateralUsd: number
  totalPnlUsd: number
  totalPnlPct: number
  entryRatio: number
  feesUsd: number
  signature: string | null
  solscanUrl: string | null
  logs: string[]
  guardProgram?: string
  computeUnits?: number | null
}

export interface UnifiedRejected {
  title: string
  badge: string
  explanation: string
  longSymbol: string
  shortSymbol: string
  before: { symbol: string; units: number }[]
  after: { symbol: string; units: number }[]
  signature: string | null
  solscanUrl: string | null
  logs: string[]
}

const fmtUsd = (v: number, digits = 2) =>
  `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`

const fmtSignedUsd = (v: number, digits = 2) => {
  const abs = Math.abs(v)
  const d = digits === 2 && abs > 0 && abs < 0.01 ? 4 : digits
  return `${v >= 0 ? '+' : '-'}$${abs.toFixed(d)}`
}

const fmtSignedPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`
const fmtRatio = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toFixed(5))
const fmtPrice = (v: number) =>
  v >= 1000
    ? `$${v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
    : v >= 1
      ? `$${v.toFixed(2)}`
      : `$${v.toFixed(4)}`

/**
 * Only shown in local Sandbox test mode. Mainnet needs no banner.
 */
export function ModeBanner({
  mode,
  onToggleMode,
  sandboxAvailable,
}: {
  guardDeployed?: boolean
  mode: VersusMode
  onToggleMode?: () => void
  sandboxAvailable: boolean
}) {
  if (mode !== 'sandbox') return null

  return (
    <AppPressable
      accessibilityLabel="Switch back to Live Mainnet"
      disabled={!sandboxAvailable || !onToggleMode}
      onPress={onToggleMode}
      style={{
        alignItems: 'center',
        backgroundColor: 'rgba(242,193,78,0.1)',
        borderColor: 'rgba(242,193,78,0.28)',
        borderRadius: 12,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 8,
        justifyContent: 'space-between',
        minHeight: 36,
        paddingHorizontal: 12,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 7 }}>
        <FlaskConical color={colors.riskyFg} size={13} />
        <Text style={[text.micro, { color: colors.riskyFg, fontWeight: '600' }]}>Sandbox · Test funds</Text>
      </View>
      {sandboxAvailable && onToggleMode ? (
        <Text style={[text.micro, { color: colors.textMuted }]}>Switch to Live</Text>
      ) : null}
    </AppPressable>
  )
}

function Surface({ children, style }: { children: React.ReactNode; style?: object }) {
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
          borderRadius: 18,
          borderWidth: 1,
          padding: 16,
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}

function MetricRow({
  label,
  onPress,
  rightChevron,
  rightIcon,
  value,
  valueColor,
}: {
  label: string
  onPress?: () => void
  rightChevron?: boolean
  rightIcon?: React.ReactNode
  value: string
  valueColor?: string
}) {
  const inner = (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 32 }}>
      <Text style={[text.body, { color: colors.textMuted, fontSize: 14 }]}>{label}</Text>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 5 }}>
        <Text style={[text.bodyStrong, tabular, { color: valueColor ?? colors.text, fontSize: 14 }]}>{value}</Text>
        {rightIcon}
        {rightChevron ? <ChevronRight color={colors.textFaint} size={15} /> : null}
      </View>
    </View>
  )
  return onPress ? (
    <AppPressable accessibilityLabel={label} onPress={onPress}>
      {inner}
    </AppPressable>
  ) : (
    inner
  )
}

function Hairline({ spacing = 10 }: { spacing?: number }) {
  return <View style={{ backgroundColor: colors.hairline, height: 1, marginVertical: spacing }} />
}

// ============================================================================
// SCREEN 2 — Review Pair
// ============================================================================

export function ReviewPairView({
  busy,
  error,
  imageFor,
  mode,
  onApprove,
  onBack,
  onCycleSlippage,
  quote,
  sandboxAvailable,
}: {
  busy: boolean
  error: string | null
  guardDeployed: boolean
  imageFor: (sym: string) => string | null
  mode: VersusMode
  onApprove: () => void
  onBack: () => void
  onCycleSlippage?: () => void
  quote: UnifiedQuote
  sandboxAvailable: boolean
}) {
  const isOpen = quote.operation === 'open'
  const slipPct = (quote.slippageBps / 100).toFixed(2)

  return (
    <View style={{ flex: 1 }}>
      {/* Header */}
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 8, minHeight: 46 }}>
        <AppPressable
          accessibilityLabel="Back to pair"
          onPress={onBack}
          style={{ alignItems: 'center', height: 38, justifyContent: 'center', marginLeft: -8, width: 38 }}
        >
          <ArrowLeft color={colors.text} size={22} />
        </AppPressable>
        <Text style={[text.title, { color: colors.text }]}>{isOpen ? 'Review order' : 'Close pair'}</Text>
      </View>

      <ScrollView
        contentContainerStyle={{ gap: 14, paddingBottom: 120, paddingTop: 2 }}
        showsVerticalScrollIndicator={false}
      >
        <ModeBanner mode={mode} sandboxAvailable={sandboxAvailable} />

        {/* Pair Identity Row */}
        <View
          style={{
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: 2,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
            <View style={{ flexDirection: 'row' }}>
              <TokenAvatar imageUrl={imageFor(quote.longSymbol)} size={34} symbol={quote.longSymbol} />
              <View style={{ marginLeft: -10 }}>
                <TokenAvatar imageUrl={imageFor(quote.shortSymbol)} size={34} symbol={quote.shortSymbol} />
              </View>
            </View>
            <View>
              <Text style={[text.headline, { color: colors.text }]}>
                {`${quote.longSymbol} / ${quote.shortSymbol}`}
              </Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                {isOpen ? `Long ${quote.longSymbol} · Short ${quote.shortSymbol}` : `Close both legs · Close only`}
              </Text>
            </View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[text.micro, { color: colors.textMuted }]}>Ratio</Text>
            <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{fmtRatio(quote.expectedRatio)}</Text>
          </View>
        </View>

        {/* Two Leg Breakdown */}
        <Surface style={{ gap: 0, paddingVertical: 12 }}>
          <View
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
              <TokenAvatar imageUrl={imageFor(quote.longSymbol)} size={34} symbol={quote.longSymbol} />
              <View>
                <Text style={[text.bodyStrong, { color: colors.text }]}>
                  <Text style={{ color: colors.up }}>{isOpen ? 'Long ' : 'Close Long '}</Text>
                  {quote.longSymbol}
                </Text>
                <Text style={[text.caption, { color: colors.textMuted }]}>{`${quote.leverage}× leverage`}</Text>
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{fmtUsd(quote.longNotionalUsd)}</Text>
              <Text style={[text.micro, { color: colors.textMuted }]}>Notional</Text>
            </View>
          </View>

          <Hairline spacing={10} />

          <View
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
              <TokenAvatar imageUrl={imageFor(quote.shortSymbol)} size={34} symbol={quote.shortSymbol} />
              <View>
                <Text style={[text.bodyStrong, { color: colors.text }]}>
                  <Text style={{ color: colors.down }}>{isOpen ? 'Short ' : 'Close Short '}</Text>
                  {quote.shortSymbol}
                </Text>
                <Text style={[text.caption, { color: colors.textMuted }]}>{`${quote.leverage}× leverage`}</Text>
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{fmtUsd(quote.shortNotionalUsd)}</Text>
              <Text style={[text.micro, { color: colors.textMuted }]}>Notional</Text>
            </View>
          </View>
        </Surface>

        {/* Order Details & Guard Parameters */}
        <Surface style={{ gap: 2 }}>
          <MetricRow label="Collateral" value={fmtUsd(quote.totalCollateralUsd)} />
          <MetricRow label="Notional" value={fmtUsd(quote.grossNotionalUsd)} />
          {isOpen ? (
            <MetricRow label="Residual exposure" value={fmtUsd(quote.residualUsd)} valueColor={colors.text} />
          ) : null}
          <Hairline spacing={8} />
          <MetricRow
            label="Max slippage"
            onPress={onCycleSlippage}
            rightChevron={Boolean(onCycleSlippage)}
            value={quote.tightBoundTest ? 'Tight bound test' : `±${slipPct}%`}
            valueColor={quote.tightBoundTest ? colors.riskyFg : colors.text}
          />
          <MetricRow label="Ratio limit" value={`${isOpen ? '≤' : '≥'} ${fmtRatio(quote.ratioBound)}`} />
          <MetricRow label="Est. fee" value={`~${fmtUsd(quote.estimatedFeesUsd, 3)}`} />
          <MetricRow label="Execution" value="Atomic · 1 tx" valueColor={colors.up} />
        </Surface>

        {error ? (
          <View
            style={{
              backgroundColor: colors.dangerBg,
              borderColor: 'rgba(248,98,116,0.32)',
              borderRadius: 14,
              borderWidth: 1,
              paddingHorizontal: 14,
              paddingVertical: 11,
            }}
          >
            <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text>
          </View>
        ) : null}

        <PrimaryButton
          disabled={busy}
          label={isOpen ? 'Confirm & open' : 'Confirm & close'}
          loading={busy}
          onPress={onApprove}
        />
      </ScrollView>
    </View>
  )
}

// ============================================================================
// SCREEN 3 — Open Pair Live P&L View
// ============================================================================

export function OpenPairView({
  busy,
  chartPoints,
  error,
  imageFor,
  mode,
  onBack,
  onClosePair,
  onMovePrices,
  onRangeChange,
  pair,
  range,
  sandboxAvailable,
}: {
  busy: boolean
  chartPoints: [number, number][]
  error: string | null
  guardDeployed: boolean
  imageFor: (sym: string) => string | null
  mode: VersusMode
  onBack: () => void
  onClosePair: () => void
  onMovePrices?: () => void
  onRangeChange: (r: VersusRange) => void
  pair: UnifiedOpenPair
  range: VersusRange
  sandboxAvailable: boolean
}) {
  const [showLogs, setShowLogs] = useState(false)
  const up = pair.totalPnlUsd >= 0
  const pnlColor = up ? colors.up : colors.down

  return (
    <View style={{ flex: 1 }}>
      {/* Header */}
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          marginBottom: 8,
          minHeight: 46,
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <AppPressable
            accessibilityLabel="Back"
            onPress={onBack}
            style={{ alignItems: 'center', height: 38, justifyContent: 'center', marginLeft: -8, width: 38 }}
          >
            <ArrowLeft color={colors.text} size={22} />
          </AppPressable>
          <Text style={[text.title, { color: colors.text }]}>{`${pair.longSymbol} / ${pair.shortSymbol}`}</Text>
        </View>
        {mode === 'sandbox' && onMovePrices ? (
          <AppPressable
            accessibilityLabel="Simulate price move"
            disabled={busy}
            onPress={onMovePrices}
            style={{
              backgroundColor: colors.surface2,
              borderColor: colors.hairline,
              borderRadius: radius.pill,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingVertical: 5,
            }}
          >
            <Text style={[text.micro, { color: colors.accent }]}>Move +2% / −1%</Text>
          </AppPressable>
        ) : (
          <View
            style={{
              alignItems: 'center',
              backgroundColor: 'rgba(97,238,129,0.1)',
              borderColor: 'rgba(97,238,129,0.22)',
              borderRadius: radius.pill,
              borderWidth: 1,
              flexDirection: 'row',
              gap: 6,
              paddingHorizontal: 10,
              paddingVertical: 4,
            }}
          >
            <View style={{ backgroundColor: colors.up, borderRadius: 3, height: 6, width: 6 }} />
            <Text style={[text.micro, { color: colors.up, fontWeight: '600' }]}>Open</Text>
          </View>
        )}
      </View>

      <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        <ModeBanner mode={mode} sandboxAvailable={sandboxAvailable} />

        {/* Pair P&L Hero + Chart */}
        <Surface style={{ gap: 12 }}>
          <View style={{ gap: 2 }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>Unrealized P&L</Text>
            <Text style={[text.titleXl, tabular, { color: pnlColor, fontSize: 34, lineHeight: 40 }]}>
              {fmtSignedUsd(pair.totalPnlUsd)}
            </Text>
            <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
              <Text style={{ color: pnlColor, fontWeight: '600' }}>{fmtSignedPct(pair.totalPnlPct)}</Text>
              {` · ${fmtUsd(pair.totalCollateralUsd)} margin`}
            </Text>
          </View>

          <VersusChart
            color={pnlColor}
            height={138}
            mode="performance"
            onRangeChange={onRangeChange}
            points={chartPoints}
            range={range}
          />
        </Surface>

        {/* Unified Legs + Position Details Card */}
        <Surface style={{ gap: 0, paddingVertical: 12 }}>
          <View
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
              <TokenAvatar imageUrl={imageFor(pair.longSymbol)} size={34} symbol={pair.longSymbol} />
              <View>
                <Text style={[text.bodyStrong, { color: colors.text }]}>
                  <Text style={{ color: colors.up }}>Long </Text>
                  {pair.longSymbol}
                </Text>
                <Text style={[text.caption, tabular, { color: colors.textMuted }]}>{fmtPrice(pair.longPrice)}</Text>
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[text.bodyStrong, tabular, { color: pair.longPnlUsd >= 0 ? colors.up : colors.down }]}>
                {fmtSignedUsd(pair.longPnlUsd)}
              </Text>
              <Text style={[text.micro, tabular, { color: pair.longPnlUsd >= 0 ? colors.up : colors.down }]}>
                {fmtSignedPct(pair.longPnlPct)}
              </Text>
            </View>
          </View>

          <Hairline spacing={10} />

          <View
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
              <TokenAvatar imageUrl={imageFor(pair.shortSymbol)} size={34} symbol={pair.shortSymbol} />
              <View>
                <Text style={[text.bodyStrong, { color: colors.text }]}>
                  <Text style={{ color: colors.down }}>Short </Text>
                  {pair.shortSymbol}
                </Text>
                <Text style={[text.caption, tabular, { color: colors.textMuted }]}>{fmtPrice(pair.shortPrice)}</Text>
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[text.bodyStrong, tabular, { color: pair.shortPnlUsd >= 0 ? colors.up : colors.down }]}>
                {fmtSignedUsd(pair.shortPnlUsd)}
              </Text>
              <Text style={[text.micro, tabular, { color: pair.shortPnlUsd >= 0 ? colors.up : colors.down }]}>
                {fmtSignedPct(pair.shortPnlPct)}
              </Text>
            </View>
          </View>

          <Hairline spacing={10} />

          <MetricRow label="Entry ratio" value={fmtRatio(pair.entryRatio)} />
          <MetricRow label="Fees" value={fmtUsd(pair.feesUsd, 3)} />
          {pair.solscanUrl ? (
            <MetricRow
              label="Transaction"
              onPress={() => void Linking.openURL(pair.solscanUrl!)}
              rightIcon={<ExternalLink color={colors.textMuted} size={13} />}
              value="Solscan"
              valueColor={colors.text}
            />
          ) : null}
          {pair.logs.length > 0 ? (
            <>
              <MetricRow
                label="Execution logs"
                onPress={() => setShowLogs((v) => !v)}
                rightIcon={
                  showLogs ? (
                    <ChevronUp color={colors.textMuted} size={15} />
                  ) : (
                    <ChevronDown color={colors.textMuted} size={15} />
                  )
                }
                value={showLogs ? 'Hide' : 'Show'}
                valueColor={colors.textMuted}
              />
              {showLogs ? (
                <ScrollView
                  horizontal
                  style={{
                    backgroundColor: colors.bg,
                    borderColor: colors.hairline,
                    borderRadius: 10,
                    borderWidth: 1,
                    marginTop: 8,
                    padding: 10,
                  }}
                >
                  <Text style={[text.micro, { color: colors.textMuted, fontFamily: 'monospace' }]}>
                    {pair.logs
                      .filter((l) => !l.includes('consumed') || l.includes('spread-guard'))
                      .slice(0, 14)
                      .join('\n')}
                  </Text>
                </ScrollView>
              ) : null}
            </>
          ) : null}
        </Surface>

        {error ? (
          <View
            style={{
              backgroundColor: colors.dangerBg,
              borderColor: 'rgba(248,98,116,0.32)',
              borderRadius: 14,
              borderWidth: 1,
              paddingHorizontal: 14,
              paddingVertical: 11,
            }}
          >
            <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text>
          </View>
        ) : null}

        <PrimaryButton disabled={busy} label="Close pair" loading={busy} onPress={onClosePair} />
      </ScrollView>
    </View>
  )
}

// ============================================================================
// SCREEN 4 — Guard Reverted / Atomic Rollback View
// ============================================================================

export function GuardRejectedView({
  imageFor,
  mode,
  onBack,
  rejected,
  sandboxAvailable,
}: {
  guardDeployed: boolean
  imageFor: (sym: string) => string | null
  mode: VersusMode
  onBack: () => void
  rejected: UnifiedRejected
  sandboxAvailable: boolean
}) {
  const [logsOpen, setLogsOpen] = useState(false)

  return (
    <View style={{ flex: 1 }}>
      {/* Header */}
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 8, minHeight: 46 }}>
        <AppPressable
          accessibilityLabel="Back to Versus"
          onPress={onBack}
          style={{ alignItems: 'center', height: 38, justifyContent: 'center', marginLeft: -8, width: 38 }}
        >
          <ArrowLeft color={colors.text} size={22} />
        </AppPressable>
        <Text style={[text.title, { color: colors.text }]}>Order reverted</Text>
      </View>

      <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        <ModeBanner mode={mode} sandboxAvailable={sandboxAvailable} />

        {/* Status Card */}
        <View
          style={{
            backgroundColor: 'rgba(248,98,116,0.08)',
            borderColor: 'rgba(248,98,116,0.34)',
            borderRadius: 18,
            borderWidth: 1,
            gap: 10,
            padding: 16,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
            <AlertTriangle color={colors.down} size={22} />
            <View
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
            >
              <Text style={[text.headline, { color: colors.text }]}>{rejected.title}</Text>
              <View
                style={{
                  backgroundColor: 'rgba(248,98,116,0.18)',
                  borderRadius: radius.pill,
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                }}
              >
                <Text style={[text.micro, { color: colors.dangerFg, fontWeight: '600' }]}>{rejected.badge}</Text>
              </View>
            </View>
          </View>
          <Text style={[text.body, { color: colors.text }]}>{rejected.explanation}</Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            Both legs rolled back atomically. Zero single leg exposure remains.
          </Text>
        </View>

        {/* Position State Proof Table */}
        <Surface style={{ gap: 8 }}>
          <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>Position state</Text>
          <View style={{ flexDirection: 'row', paddingBottom: 2 }}>
            <Text style={[text.caption, { color: colors.textMuted, flex: 1 }]}>Asset</Text>
            <Text style={[text.caption, { color: colors.textMuted, textAlign: 'right', width: 76 }]}>Before</Text>
            <Text style={[text.caption, { color: colors.textMuted, textAlign: 'right', width: 76 }]}>After</Text>
          </View>
          {rejected.before.map((b, i) => {
            const a = rejected.after[i]
            return (
              <View
                key={b.symbol}
                style={{
                  alignItems: 'center',
                  borderTopColor: colors.hairline,
                  borderTopWidth: 1,
                  flexDirection: 'row',
                  paddingTop: 10,
                }}
              >
                <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8 }}>
                  <TokenAvatar imageUrl={imageFor(b.symbol)} size={22} symbol={b.symbol} />
                  <Text style={[text.bodyStrong, { color: colors.text, fontSize: 13.5 }]}>{b.symbol}</Text>
                </View>
                <Text style={[text.caption, tabular, { color: colors.textMuted, textAlign: 'right', width: 76 }]}>
                  {b.units.toFixed(2)}
                </Text>
                <Text style={[text.caption, tabular, { color: colors.text, textAlign: 'right', width: 76 }]}>
                  {(a?.units ?? b.units).toFixed(2)}
                </Text>
              </View>
            )
          })}

          {rejected.solscanUrl || rejected.logs.length > 0 ? <Hairline spacing={6} /> : null}

          {rejected.solscanUrl ? (
            <MetricRow
              label="Reverted transaction"
              onPress={() => void Linking.openURL(rejected.solscanUrl!)}
              rightIcon={<ExternalLink color={colors.textMuted} size={13} />}
              value="Solscan"
            />
          ) : null}

          {rejected.logs.length > 0 ? (
            <>
              <MetricRow
                label="Execution logs"
                onPress={() => setLogsOpen((v) => !v)}
                rightIcon={
                  logsOpen ? (
                    <ChevronUp color={colors.textMuted} size={15} />
                  ) : (
                    <ChevronDown color={colors.textMuted} size={15} />
                  )
                }
                value={logsOpen ? 'Hide' : 'Show'}
                valueColor={colors.textMuted}
              />
              {logsOpen ? (
                <ScrollView
                  horizontal
                  style={{
                    backgroundColor: colors.bg,
                    borderColor: colors.hairline,
                    borderRadius: 10,
                    borderWidth: 1,
                    marginTop: 4,
                    padding: 10,
                  }}
                >
                  <Text style={[text.micro, { color: colors.textMuted, fontFamily: 'monospace' }]}>
                    {rejected.logs.join('\n')}
                  </Text>
                </ScrollView>
              ) : null}
            </>
          ) : null}
        </Surface>

        <PrimaryButton label="Back to Versus" onPress={onBack} />
      </ScrollView>
    </View>
  )
}
