import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FileText,
  FlaskConical,
  Link2,
  ShieldCheck,
  X,
  XCircle,
  Zap,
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

export function ModeBanner({
  guardDeployed,
  mode,
  onToggleMode,
  sandboxAvailable,
}: {
  guardDeployed: boolean
  mode: VersusMode
  onToggleMode?: () => void
  sandboxAvailable: boolean
}) {
  const isSandbox = mode === 'sandbox'
  const bg = isSandbox ? 'rgba(242,193,78,0.12)' : guardDeployed ? 'rgba(97,238,129,0.11)' : 'rgba(242,193,78,0.12)'
  const border = isSandbox ? 'rgba(242,193,78,0.38)' : guardDeployed ? 'rgba(97,238,129,0.34)' : 'rgba(242,193,78,0.38)'
  const fg = isSandbox ? colors.riskyFg : guardDeployed ? colors.accent : colors.riskyFg
  const label = isSandbox
    ? 'SANDBOX · TEST FUNDS'
    : guardDeployed
      ? 'MAINNET · ATOMIC EXECUTION'
      : 'MAINNET · ATOMIC EXECUTION'

  return (
    <AppPressable
      accessibilityLabel="Switch Versus mode"
      disabled={!sandboxAvailable || !onToggleMode}
      onPress={onToggleMode}
      style={{
        alignItems: 'center',
        backgroundColor: bg,
        borderColor: border,
        borderRadius: 12,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 8,
        justifyContent: 'center',
        marginBottom: 14,
        minHeight: 38,
        paddingHorizontal: 14,
      }}
    >
      {isSandbox ? <FlaskConical color={fg} size={14} /> : <Zap color={fg} size={14} />}
      <Text style={[text.micro, { color: fg, fontWeight: '700', letterSpacing: 0.6 }]}>{label}</Text>
      {sandboxAvailable ? (
        <Text style={[text.micro, { color: colors.textMuted, marginLeft: 4 }]}>
          {isSandbox ? '· Switch Live' : '· Switch Sandbox'}
        </Text>
      ) : null}
    </AppPressable>
  )
}

function Card({ children, style }: { children: React.ReactNode; style?: object }) {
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
  value,
  valueColor,
}: {
  label: string
  onPress?: () => void
  rightChevron?: boolean
  value: string
  valueColor?: string
}) {
  const inner = (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 30 }}>
      <Text style={[text.body, { color: colors.textMuted }]}>{label}</Text>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
        <Text style={[text.bodyStrong, tabular, { color: valueColor ?? colors.text, fontSize: 14 }]}>{value}</Text>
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

function Hairline() {
  return <View style={{ backgroundColor: colors.hairline, height: 1, marginVertical: 10 }} />
}

// ============================================================================
// SCREEN 2 — Review Pair (matches reference screen 2)
// ============================================================================

export function ReviewPairView({
  busy,
  error,
  guardDeployed,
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
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, marginBottom: 8, minHeight: 48 }}>
        <AppPressable
          accessibilityLabel="Back to pair"
          onPress={onBack}
          style={{ alignItems: 'center', height: 40, justifyContent: 'center', marginLeft: -8, width: 40 }}
        >
          <ArrowLeft color={colors.text} size={22} />
        </AppPressable>
        <Text style={[text.title, { color: colors.text }]}>{isOpen ? 'Review pair' : 'Review close'}</Text>
      </View>

      <ScrollView
        contentContainerStyle={{ gap: 14, paddingBottom: 118, paddingTop: 2 }}
        showsVerticalScrollIndicator={false}
      >
        <ModeBanner guardDeployed={guardDeployed} mode={mode} sandboxAvailable={sandboxAvailable} />

        {/* Pair header row */}
        <View
          style={{
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: 2,
            paddingVertical: 2,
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
              <Text
                style={[text.headline, { color: colors.text }]}
              >{`${quote.longSymbol} / ${quote.shortSymbol}`}</Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                {isOpen
                  ? `Long ${quote.longSymbol} · Short ${quote.shortSymbol}`
                  : `Close ${quote.longSymbol} · Close ${quote.shortSymbol}`}
              </Text>
            </View>
          </View>
          <View
            style={{
              backgroundColor: colors.surface2,
              borderColor: colors.hairline,
              borderRadius: radius.pill,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingVertical: 5,
            }}
          >
            <Text
              style={[text.micro, tabular, { color: colors.text }]}
            >{`Ratio ${fmtRatio(quote.expectedRatio)}`}</Text>
          </View>
        </View>

        {/* Two Leg Cards */}
        <Card style={{ gap: 0, paddingVertical: 12 }}>
          <View
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
              <TokenAvatar imageUrl={imageFor(quote.longSymbol)} size={36} symbol={quote.longSymbol} />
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
              <Text style={[text.caption, { color: colors.textMuted }]}>Notional</Text>
            </View>
          </View>

          <Hairline />

          <View
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
              <TokenAvatar imageUrl={imageFor(quote.shortSymbol)} size={36} symbol={quote.shortSymbol} />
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
              <Text style={[text.caption, { color: colors.textMuted }]}>Notional</Text>
            </View>
          </View>
        </Card>

        {/* Numbers & Guard Bounds Card */}
        <Card style={{ gap: 2 }}>
          <MetricRow label="Total collateral" value={fmtUsd(quote.totalCollateralUsd)} />
          <MetricRow label="Gross notional" value={fmtUsd(quote.grossNotionalUsd)} />
          {isOpen ? (
            <MetricRow label="Residual exposure" value={fmtUsd(quote.residualUsd)} valueColor={colors.up} />
          ) : null}
          <Hairline />
          <MetricRow
            label="Price bounds (max slippage)"
            onPress={onCycleSlippage}
            rightChevron={Boolean(onCycleSlippage)}
            value={quote.tightBoundTest ? 'Tight Guard test' : `±${slipPct}%`}
            valueColor={quote.tightBoundTest ? colors.riskyFg : colors.text}
          />
          <MetricRow
            label={`Ratio limit (${quote.longSymbol} / ${quote.shortSymbol})`}
            value={`${isOpen ? '≤' : '≥'} ${fmtRatio(quote.ratioBound)}`}
          />
          <MetricRow label="Estimated fees" value={`≈ ${fmtUsd(quote.estimatedFeesUsd, 3)}`} />
        </Card>

        {/* Atomic Execution Guarantee Card */}
        <Card style={{ backgroundColor: 'rgba(97,238,129,0.05)', borderColor: 'rgba(97,238,129,0.2)', gap: 8 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: colors.accentTint,
                borderRadius: 10,
                height: 32,
                justifyContent: 'center',
                width: 32,
              }}
            >
              <Link2 color={colors.accent} size={17} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
                Atomic execution (Versus Guard)
              </Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                {isOpen
                  ? 'Opens two linked Phoenix orders in one transaction with pair checks.'
                  : 'Closes both Phoenix legs reduce-only in one transaction until flat.'}
              </Text>
            </View>
          </View>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, marginLeft: 42 }}>
            <Check color={colors.up} size={14} />
            <Text style={[text.caption, { color: colors.text }]}>Both fill or both revert.</Text>
          </View>
        </Card>

        {error ? (
          <View
            style={{
              backgroundColor: colors.dangerBg,
              borderColor: 'rgba(248,98,116,0.35)',
              borderRadius: 14,
              borderWidth: 1,
              padding: 12,
            }}
          >
            <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text>
          </View>
        ) : null}

        <PrimaryButton
          disabled={busy}
          label={
            mode === 'sandbox'
              ? isOpen
                ? 'Approve sandbox pair'
                : 'Approve sandbox close'
              : isOpen
                ? 'Approve & open pair'
                : 'Approve & close pair'
          }
          loading={busy}
          onPress={onApprove}
        />
        <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
          {mode === 'sandbox'
            ? 'Local VM · no real funds · fixture signer.'
            : '1 wallet signature · real Solana mainnet Phoenix + Spread Guard.'}
        </Text>
      </ScrollView>
    </View>
  )
}

// ============================================================================
// SCREEN 3 — Open Pair Live P&L View (matches reference screen 3)
// ============================================================================

export function OpenPairView({
  busy,
  chartPoints,
  error,
  guardDeployed,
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
          marginBottom: 10,
          minHeight: 48,
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <AppPressable
            accessibilityLabel="Back"
            onPress={onBack}
            style={{ alignItems: 'center', height: 40, justifyContent: 'center', marginLeft: -8, width: 40 }}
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
        ) : null}
      </View>

      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 118 }} showsVerticalScrollIndicator={false}>
        <ModeBanner guardDeployed={guardDeployed} mode={mode} sandboxAvailable={sandboxAvailable} />

        {/* Pair P&L Hero + Chart */}
        <Card style={{ gap: 10 }}>
          <View style={{ alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <Text style={[text.caption, { color: colors.textMuted }]}>Pair P&L</Text>
              <Text style={[text.titleXl, tabular, { color: pnlColor, fontSize: 32, lineHeight: 38 }]}>
                {fmtSignedUsd(pair.totalPnlUsd)}
              </Text>
              <Text style={[text.caption, tabular, { color: pnlColor }]}>
                {`${fmtSignedPct(pair.totalPnlPct)} on ${fmtUsd(pair.totalCollateralUsd)} collateral`}
              </Text>
            </View>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: colors.safeBg,
                borderColor: 'rgba(97,238,129,0.3)',
                borderRadius: radius.pill,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <View style={{ backgroundColor: colors.up, borderRadius: 4, height: 6, width: 6 }} />
              <Text style={[text.micro, { color: colors.safeFg, fontWeight: '600' }]}>Pair open</Text>
            </View>
          </View>

          <VersusChart
            color={pnlColor}
            height={132}
            mode="performance"
            onRangeChange={onRangeChange}
            points={chartPoints}
            range={range}
          />
        </Card>

        {/* Per-Leg Live P&L Card */}
        <Card style={{ gap: 0, paddingVertical: 12 }}>
          <View
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
              <TokenAvatar imageUrl={imageFor(pair.longSymbol)} size={36} symbol={pair.longSymbol} />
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

          <Hairline />

          <View
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
              <TokenAvatar imageUrl={imageFor(pair.shortSymbol)} size={36} symbol={pair.shortSymbol} />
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

          <Hairline />
          <MetricRow label="Entry ratio" value={fmtRatio(pair.entryRatio)} />
          <MetricRow label="Fees" value={`− ${fmtUsd(pair.feesUsd, 3)}`} />
        </Card>

        {/* Guard Execution Receipt Card */}
        <Card style={{ backgroundColor: 'rgba(97,238,129,0.05)', borderColor: 'rgba(97,238,129,0.22)', gap: 8 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <ShieldCheck color={colors.accent} size={22} />
              <View>
                <Text style={[text.bodyStrong, { color: colors.text, fontSize: 13.5 }]}>
                  Versus Guard · Execution receipt
                </Text>
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, marginTop: 2 }}>
                  <CheckCircle2 color={colors.up} size={13} />
                  <Text style={[text.caption, { color: colors.up }]}>Guard passed</Text>
                </View>
              </View>
            </View>
            {pair.solscanUrl ? (
              <AppPressable
                accessibilityLabel="View on Solscan"
                onPress={() => void Linking.openURL(pair.solscanUrl!)}
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.surface2,
                  borderColor: colors.hairline,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: 4,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                }}
              >
                <Text style={[text.micro, { color: colors.text }]}>Solscan</Text>
                <ExternalLink color={colors.textMuted} size={12} />
              </AppPressable>
            ) : (
              <View
                style={{
                  backgroundColor: colors.surface2,
                  borderColor: colors.hairline,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                }}
              >
                <Text style={[text.micro, { color: colors.textMuted }]}>Local transaction</Text>
              </View>
            )}
          </View>
          {showLogs && pair.logs.length > 0 ? (
            <ScrollView horizontal style={{ marginTop: 4 }}>
              <Text style={[text.micro, { color: colors.textMuted, fontFamily: 'monospace' }]}>
                {pair.logs
                  .filter((l) => !l.includes('consumed') || l.includes('spread-guard'))
                  .slice(0, 14)
                  .join('\n')}
              </Text>
            </ScrollView>
          ) : null}
        </Card>

        {error ? <Text style={[text.caption, { color: colors.dangerFg, textAlign: 'center' }]}>{error}</Text> : null}

        {/* Bottom 2-Button Bar */}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 2 }}>
          <AppPressable
            accessibilityLabel="View execution logs"
            onPress={() => setShowLogs((v) => !v)}
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface2,
              borderColor: colors.hairline,
              borderRadius: radius.button,
              borderWidth: 1,
              flexDirection: 'row',
              gap: 8,
              justifyContent: 'center',
              minHeight: 54,
            }}
            wrapperStyle={{ flex: 1 }}
          >
            <FileText color={colors.text} size={16} />
            <Text style={[text.bodyStrong, { color: colors.text }]}>{showLogs ? 'Hide logs' : 'View logs'}</Text>
          </AppPressable>
          <AppPressable
            accessibilityLabel="Close pair"
            disabled={busy}
            onPress={onClosePair}
            style={{
              alignItems: 'center',
              backgroundColor: colors.accent,
              borderRadius: radius.button,
              flexDirection: 'row',
              gap: 8,
              justifyContent: 'center',
              minHeight: 54,
              opacity: busy ? 0.6 : 1,
            }}
            wrapperStyle={{ flex: 1 }}
          >
            <XCircle color={colors.accentInk} size={18} />
            <Text style={[text.button, { color: colors.accentInk }]}>Close pair</Text>
          </AppPressable>
        </View>
      </ScrollView>
    </View>
  )
}

// ============================================================================
// SCREEN 4 — Versus Guard Rejection / Rollback View (matches reference screen 4)
// ============================================================================

export function GuardRejectedView({
  guardDeployed,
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
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, marginBottom: 10, minHeight: 48 }}>
        <AppPressable
          accessibilityLabel="Back to pair"
          onPress={onBack}
          style={{ alignItems: 'center', height: 40, justifyContent: 'center', marginLeft: -8, width: 40 }}
        >
          <ArrowLeft color={colors.text} size={22} />
        </AppPressable>
        <Text style={[text.title, { color: colors.text }]}>Versus Guard</Text>
      </View>

      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 118 }} showsVerticalScrollIndicator={false}>
        <ModeBanner guardDeployed={guardDeployed} mode={mode} sandboxAvailable={sandboxAvailable} />

        {/* Red-bordered Rejection Hero Card */}
        <View
          style={{
            backgroundColor: 'rgba(248,98,116,0.09)',
            borderColor: 'rgba(248,98,116,0.45)',
            borderRadius: 18,
            borderWidth: 1,
            gap: 10,
            padding: 16,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
            <AlertTriangle color={colors.down} size={28} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[text.headline, { color: colors.text }]}>{rejected.title}</Text>
              <View
                style={{
                  alignSelf: 'flex-start',
                  backgroundColor: 'rgba(248,98,116,0.22)',
                  borderRadius: radius.pill,
                  paddingHorizontal: 10,
                  paddingVertical: 3,
                }}
              >
                <Text style={[text.micro, { color: colors.dangerFg, fontWeight: '700' }]}>{rejected.badge}</Text>
              </View>
            </View>
          </View>
          <Text style={[text.body, { color: colors.text }]}>{rejected.explanation}</Text>
        </View>

        {/* Two Reverted Leg Rows */}
        <Card style={{ gap: 0, paddingVertical: 10 }}>
          {[rejected.longSymbol, rejected.shortSymbol].map((sym, idx) => (
            <View key={sym}>
              {idx > 0 ? <Hairline /> : null}
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 6 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.dangerBg,
                    borderRadius: radius.pill,
                    height: 24,
                    justifyContent: 'center',
                    width: 24,
                  }}
                >
                  <X color={colors.down} size={14} />
                </View>
                <TokenAvatar imageUrl={imageFor(sym)} size={32} symbol={sym} />
                <View>
                  <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>{`${sym} leg reverted`}</Text>
                  <Text style={[text.caption, { color: colors.textMuted }]}>No position opened</Text>
                </View>
              </View>
            </View>
          ))}
        </Card>

        {/* Position State Before/After Table */}
        <Card style={{ gap: 8 }}>
          <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>Position state</Text>
          <View style={{ flexDirection: 'row', paddingBottom: 4 }}>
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
                  paddingTop: 8,
                }}
              >
                <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8 }}>
                  <TokenAvatar imageUrl={imageFor(b.symbol)} size={22} symbol={b.symbol} />
                  <Text style={[text.bodyStrong, { color: colors.text, fontSize: 13.5 }]}>{b.symbol}</Text>
                </View>
                <Text style={[text.caption, tabular, { color: colors.text, textAlign: 'right', width: 76 }]}>
                  {b.units.toFixed(2)}
                </Text>
                <Text style={[text.caption, tabular, { color: colors.text, textAlign: 'right', width: 76 }]}>
                  {(a?.units ?? b.units).toFixed(2)}
                </Text>
              </View>
            )
          })}
        </Card>

        {/* Green Safety Guarantee Card */}
        <View
          style={{
            alignItems: 'center',
            backgroundColor: 'rgba(97,238,129,0.09)',
            borderColor: 'rgba(97,238,129,0.28)',
            borderRadius: 16,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 12,
            padding: 14,
          }}
        >
          <CheckCircle2 color={colors.up} size={22} />
          <View style={{ flex: 1 }}>
            <Text style={[text.bodyStrong, { color: colors.text, fontSize: 13.5 }]}>
              No unintended single leg remains.
            </Text>
            <Text style={[text.caption, { color: colors.textMuted }]}>Transaction fee may apply.</Text>
          </View>
        </View>

        {/* Expandable Execution Logs */}
        <Card style={{ gap: 8, paddingVertical: 12 }}>
          <AppPressable
            accessibilityLabel="View execution logs"
            onPress={() => setLogsOpen((v) => !v)}
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
              <FileText color={colors.textMuted} size={16} />
              <Text style={[text.bodyStrong, { color: colors.text, fontSize: 13.5 }]}>
                {mode === 'sandbox' ? 'View local execution logs' : 'View on-chain execution logs'}
              </Text>
            </View>
            {logsOpen ? (
              <ChevronUp color={colors.textMuted} size={18} />
            ) : (
              <ChevronDown color={colors.textMuted} size={18} />
            )}
          </AppPressable>
          {logsOpen ? (
            <View style={{ gap: 8 }}>
              {rejected.solscanUrl ? (
                <AppPressable
                  accessibilityLabel="Open on Solscan"
                  onPress={() => void Linking.openURL(rejected.solscanUrl!)}
                  style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}
                >
                  <Text style={[text.caption, { color: colors.accent }]}>View reverted tx on Solscan</Text>
                  <ExternalLink color={colors.accent} size={13} />
                </AppPressable>
              ) : null}
              <ScrollView horizontal>
                <Text style={[text.micro, { color: colors.textMuted, fontFamily: 'monospace' }]}>
                  {rejected.logs.join('\n') || 'No program logs recorded.'}
                </Text>
              </ScrollView>
            </View>
          ) : null}
        </Card>

        {/* Back to pair button */}
        <AppPressable
          accessibilityLabel="Back to pair"
          onPress={onBack}
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderColor: colors.hairline,
            borderRadius: radius.button,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 54,
          }}
        >
          <ArrowLeft color={colors.text} size={18} />
          <Text style={[text.bodyStrong, { color: colors.text }]}>Back to pair</Text>
        </AppPressable>
      </ScrollView>
    </View>
  )
}
