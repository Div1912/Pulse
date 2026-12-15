import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Camera, ChevronLeft, History, Inbox, Pencil, Share2 } from 'lucide-react-native'
import { useState } from 'react'
import { Alert, ScrollView, Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import {
  approveLensPlan,
  evaluateLensSetup,
  fetchLensShare,
  parseLensSignal,
  planHeldPosition,
  recordLensJournal,
  watchLensEntry,
} from '@/features/lens/data-access/lens-api'
import { usePriceAlerts } from '@/features/alerts/data-access/use-price-alerts'
import { LensCameraModal, LensEditModal } from '@/features/lens/ui/lens-edit-modal'
import { LensPerpReceiptModal } from '@/features/lens/ui/lens-perp-receipt-modal'
import { LensPlanCheckCard } from '@/features/lens/ui/lens-plan-check-card'
import { LensShareCardModal } from '@/features/lens/ui/lens-share-card'
import { LensVerdictCard } from '@/features/lens/ui/lens-verdict-card'
import { useIncomingSharedImage } from '@/features/lens/use-incoming-share'
import { useLensExecute } from '@/features/lens/use-lens-execute'
import { formatPerpPrice } from '@/features/perps/perp-format'
import { $perpMode } from '@/features/perps/perp-mode-store'
import { setPracticeOn } from '@/features/practice/practice-store'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import type { LensDraftView, LensSizeView, LensVenue } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { useMoney } from '@/shared/use-money'
import { useToken } from '@/features/token/data-access/use-token'

const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'

/** A SOL setup built around today's price (entry now, TP +6%, SL −3%), so the example is always a live, valid setup. */
function exampleSignal(price: number | null) {
  if (!(price !== null && price > 0)) return null
  const r = (n: number) => (n >= 10 ? n.toFixed(2) : n.toPrecision(4))
  return `SOL LONG\nEntry: $${r(price)}\nTarget: $${r(price * 1.06)}\nStop loss: $${r(price * 0.97)}`
}

const RISK_CHIPS = [5, 10, 25, 50] as const

/**
 * One line that says what the net figure includes. Entry is "known" when it comes from a buy quote or the venue's fee
 * for a trade made now, and "estimated" for a resting limit. Exit is always an estimate: it happens later.
 */
function costLine(sizing: LensSizeView, money: (n: number) => string): string {
  if (sizing.costsNote !== null && sizing.netRR === null) return sizing.costsNote
  if (sizing.entryCostUsd === null || sizing.exitCostUsd === null) return ''
  const venue = sizing.costSource === 'jupiter_quote' ? 'Jupiter' : 'Phoenix'
  const entry = `${sizing.entryCostKind === 'estimated' ? '~' : ''}${money(sizing.entryCostUsd)}`
  return `${venue} fees · Entry ${entry} · Exit ~${money(sizing.exitCostUsd)}`
}

export function LensFeature() {
  const router = useRouter()
  const execute = useLensExecute()
  const params = useLocalSearchParams<{ id?: string; imageUri?: string; text?: string }>()
  const queryClient = useQueryClient()
  const session = useStore($session)
  const perpMode = useStore($perpMode)
  const money = useMoney()

  const signedIn = session !== null && !session.user.local && isBackendConfigured

  const [rawInput, setRawInput] = useState(typeof params.text === 'string' ? params.text : '')
  const [draft, setDraft] = useState<LensDraftView | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [parsing, setParsing] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const [riskBudgetUsd, setRiskBudgetUsd] = useState<number>(10)
  const [customRisk, setCustomRisk] = useState('')
  const [venuePref, setVenuePref] = useState<'auto' | LensVenue>('auto')
  const [editOpen, setEditOpen] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [actionBusy, setActionBusy] = useState<string | null>(null)
  const [holdModeOpen, setHoldModeOpen] = useState(false)
  const [holdSymbol, setHoldSymbol] = useState('')
  const [holdEntry, setHoldEntry] = useState('')
  const [holdQty, setHoldQty] = useState('')
  const [holdSide, setHoldSide] = useState<'long' | 'short'>('long')
  const priceAlerts = usePriceAlerts()
  /** Set once the user starts over, so a shared link or share-sheet import does not come back. */
  const [cleared, setCleared] = useState(false)
  const sol = useToken(WRAPPED_SOL)
  const example = exampleSignal(sol.data?.priceUsd ? Number(sol.data.priceUsd) : null)

  const sharedId = typeof params.id === 'string' && params.id.trim() ? params.id.trim() : null
  const incomingText = typeof params.text === 'string' && params.text.trim() ? params.text.trim() : null
  const incomingImageUri = typeof params.imageUri === 'string' && params.imageUri.trim() ? params.imageUri.trim() : null

  const sharedQuery = useQuery({
    enabled: sharedId !== null && draft === null && isBackendConfigured,
    queryFn: () => fetchLensShare(sharedId!, session?.token),
    queryKey: ['lens-share', sharedId],
    retry: false,
  })

  const paramParseQuery = useQuery({
    enabled: incomingText !== null && sharedId === null && draft === null && isBackendConfigured,
    queryFn: () => parseLensSignal({ text: incomingText! }),
    queryKey: ['lens-param-parse', incomingText],
    retry: false,
  })

  const sharedImageQuery = useIncomingSharedImage(
    incomingImageUri,
    sharedId === null && incomingText === null && draft === null,
  )

  const activeDraft =
    draft ??
    (cleared
      ? null
      : (sharedQuery.data?.snapshot.draft ?? paramParseQuery.data?.draft ?? sharedImageQuery.data?.draft ?? null))
  const activeWarnings =
    draft || cleared ? warnings : (paramParseQuery.data?.warnings ?? sharedImageQuery.data?.warnings ?? [])
  const activeParseError =
    parseError ??
    (cleared
      ? null
      : sharedQuery.error instanceof ApiError
        ? sharedQuery.error.message
        : paramParseQuery.error instanceof ApiError
          ? paramParseQuery.error.message
          : sharedImageQuery.error instanceof ApiError
            ? sharedImageQuery.error.message
            : null)
  const isBusyParsing = parsing || sharedQuery.isFetching || paramParseQuery.isFetching || sharedImageQuery.isFetching

  async function runParse(body: { text?: string; imageBase64?: string; mimeType?: string }) {
    setParsing(true)
    setParseError(null)
    try {
      const res = await parseLensSignal(body)
      setDraft(res.draft)
      setWarnings(res.warnings)
      setVenuePref('auto')
    } catch (error) {
      setParseError(error instanceof ApiError ? error.message : 'Could not parse that trading setup.')
    } finally {
      setParsing(false)
    }
  }

  const effectiveRisk = Number(customRisk) > 0 ? Math.min(1000, Number(customRisk)) : riskBudgetUsd

  const evaluation = useQuery({
    enabled: activeDraft !== null && isBackendConfigured,
    queryFn: () =>
      evaluateLensSetup(
        {
          draft: activeDraft!,
          mode: perpMode,
          riskBudgetUsd: effectiveRisk,
          venue: venuePref,
        },
        session?.token,
      ),
    queryKey: ['lens-eval', activeDraft, effectiveRisk, venuePref, perpMode, session?.user.wallet],
    refetchInterval: 15_000,
  })

  const ev = evaluation.data ?? null

  async function handlePracticeOrSkip(decision: 'practice' | 'skipped') {
    if (!activeDraft) return
    if (!signedIn || !session) {
      router.push(ROUTES.start)
      return
    }
    setActionBusy(decision)
    try {
      await recordLensJournal(session.token, {
        decision,
        draft: activeDraft,
        mode: perpMode,
        openPractice: decision === 'practice',
        riskBudgetUsd: effectiveRisk,
        venue: venuePref,
      })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['practice'] }),
        queryClient.invalidateQueries({ queryKey: ['practice-perps'] }),
        queryClient.invalidateQueries({ queryKey: ['lens-journal'] }),
      ])
      if (decision === 'practice') {
        Alert.alert(
          'Added to Practice',
          `Opened paper ${activeDraft.side.toUpperCase()} on ${ev?.asset.symbol ?? activeDraft.symbolOrMint} with your targets attached.`,
          [
            { style: 'cancel', text: 'Stay' },
            {
              onPress: () => {
                setPracticeOn(true)
                router.push(ev?.asset.activeVenue === 'perp' ? ROUTES.perps : ROUTES.portfolio)
              },
              text: 'View position',
            },
          ],
        )
      } else {
        Alert.alert(
          'Tracking this setup',
          'For 48 hours Pulse watches whether target or stop loss is hit first and how far price moves, then sends you the result with what you would have made or lost.',
          [
            { style: 'cancel', text: 'Stay' },
            { onPress: () => router.push(ROUTES.lensHistory), text: 'Open Journal' },
          ],
        )
      }
    } catch (error) {
      Alert.alert('Action failed', error instanceof ApiError ? error.message : 'Please try again.')
    } finally {
      setActionBusy(null)
    }
  }

  async function handleWatchEntry() {
    if (!activeDraft || !ev) return
    if (!signedIn || !session) {
      router.push(ROUTES.start)
      return
    }
    setActionBusy('watch')
    try {
      await watchLensEntry(session.token, { draft: activeDraft, riskBudgetUsd: effectiveRisk, venue: venuePref })
      Alert.alert(
        'Watching entry zone',
        `Pulse will notify you once when ${ev.asset.symbol} enters your entry band and the plan still passes.`,
      )
    } catch (error) {
      Alert.alert('Watch entry failed', error instanceof ApiError ? error.message : 'Please try again.')
    } finally {
      setActionBusy(null)
    }
  }

  async function handleApprovedMarketExecute() {
    if (!ev || !activeDraft || !execute?.onMarketExecute) return
    if (ev.planCheck?.tradeNowBlocked) {
      Alert.alert('Blocked by Plan Check', ev.planCheck.blockReason ?? 'Fix failing checks before trading.')
      return
    }
    setActionBusy('approve')
    try {
      const check = await approveLensPlan(
        {
          draft: activeDraft,
          mode: perpMode,
          reviewedPriceUsd: ev.asset.priceUsd,
          riskBudgetUsd: effectiveRisk,
          venue: venuePref,
        },
        session?.token,
      )
      if (!check.ok) {
        Alert.alert(
          'Quote changed — re-confirm',
          check.changes.join('\n') || 'Price or Plan Check changed since you reviewed. Check the refreshed numbers.',
        )
        void evaluation.refetch()
        return
      }
      execute.onMarketExecute(check.freshEvaluation)
    } catch (error) {
      Alert.alert('Fresh quote check failed', error instanceof ApiError ? error.message : 'Please try again.')
    } finally {
      setActionBusy(null)
    }
  }

  async function handleExtraTargetAlerts() {
    if (!ev || !ev.asset.mint || ev.draft.targets.length < 2) return
    if (!signedIn || !session) {
      router.push(ROUTES.start)
      return
    }
    const extras = ev.draft.targets.slice(1)
    setActionBusy('targets')
    try {
      for (const targetPrice of extras) {
        await priceAlerts.create.mutateAsync({
          direction: ev.draft.side === 'long' ? 'above' : 'below',
          kind: 'spot',
          mint: ev.asset.mint,
          repeat: false,
          symbol: ev.asset.symbol,
          targetPriceUsd: targetPrice,
        })
      }
      Alert.alert(
        'Target alerts created',
        `Added ${extras.length} price alert(s) for your extra targets on ${ev.asset.symbol}.`,
      )
    } catch (error) {
      Alert.alert('Could not create target alerts', error instanceof ApiError ? error.message : 'Please try again.')
    } finally {
      setActionBusy(null)
    }
  }

  async function handleHeldPositionPlan() {
    const entryNum = Number(holdEntry)
    const qtyNum = Number(holdQty)
    if (!holdSymbol.trim() || !(entryNum > 0) || !(qtyNum > 0)) {
      Alert.alert('Enter your holding', 'Provide token symbol/mint, average entry price, and quantity.')
      return
    }
    setActionBusy('hold')
    try {
      const res = await planHeldPosition(
        {
          entryPriceUsd: entryNum,
          quantity: qtyNum,
          riskBudgetUsd: effectiveRisk,
          side: holdSide,
          symbolOrMint: holdSymbol.trim(),
        },
        session?.token,
      )
      setDraft(res.evaluation.draft)
      setHoldModeOpen(false)
    } catch (error) {
      Alert.alert('Could not size position', error instanceof ApiError ? error.message : 'Please try again.')
    } finally {
      setActionBusy(null)
    }
  }

  function startOver() {
    setDraft(null)
    setWarnings([])
    setRawInput('')
    setParseError(null)
    setVenuePref('auto')
    setCleared(true)
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.trade))

  const canTradeNow = ev !== null && (ev.lifecycle.status === 'valid_entry' || ev.lifecycle.status === 'late_drifted')
  const showSizing = ev !== null && (canTradeNow || ev.lifecycle.status === 'waiting_for_entry')

  const activeSizing =
    ev?.lifecycle.status === 'late_drifted' && ev.limitSizing?.ok ? ev.limitSizing : (ev?.marketSizing ?? null)

  /** The R:R before fees for the plan that is being sized: original entry for a limit, live price otherwise. */
  const sizedAtOriginal = ev?.lifecycle.status === 'late_drifted' && ev.limitSizing?.ok
  const grossRR = ev ? (sizedAtOriginal ? ev.math.originalRR : ev.math.currentRR) : null
  const netRRColor =
    activeSizing?.netRR == null
      ? colors.textMuted
      : activeSizing.netRR >= 1.5
        ? colors.safeFg
        : activeSizing.netRR >= 0.8
          ? colors.riskyFg
          : colors.dangerFg

  const assetHeader = activeDraft ? (
    <View style={{ gap: 10 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
        <TokenAvatar
          imageUrl={ev?.asset.imageUrl ?? null}
          size={36}
          symbol={ev?.asset.symbol ?? activeDraft.symbolOrMint}
        />
        <View style={{ flex: 1 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>
            {`${ev?.asset.symbol ?? activeDraft.symbolOrMint} · ${activeDraft.side === 'long' ? 'Long' : 'Short'}`}
          </Text>
          {ev && ev.asset.availableVenues.length < 2 ? (
            <Text style={[text.micro, { color: colors.textMuted }]}>
              {ev.asset.activeVenue === 'perp' ? 'Perp on Phoenix' : 'Spot on Jupiter'}
            </Text>
          ) : null}
        </View>
        <AppPressable
          accessibilityLabel="Edit levels"
          onPress={() => setEditOpen(true)}
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderRadius: radius.pill,
            flexDirection: 'row',
            gap: 5,
            paddingHorizontal: 11,
            paddingVertical: 6,
          }}
        >
          <Pencil color={colors.textMuted} size={13} />
          <Text style={[text.micro, { color: colors.text }]}>Edit</Text>
        </AppPressable>
      </View>

      {ev && ev.asset.availableVenues.length > 1 ? (
        <View
          style={{
            backgroundColor: colors.surface2,
            borderColor: colors.hairline,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            padding: 3,
          }}
        >
          {ev.asset.availableVenues.map((v) => {
            const active = ev.asset.activeVenue === v
            return (
              <AppPressable
                key={v}
                onPress={() => setVenuePref(v)}
                style={{
                  alignItems: 'center',
                  backgroundColor: active ? 'rgba(255,255,255,0.11)' : 'transparent',
                  borderRadius: 9,
                  paddingVertical: 6,
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <Text style={[text.micro, { color: active ? colors.text : colors.textMuted, fontWeight: '600' }]}>
                  {v === 'perp' ? 'Perp' : 'Spot'}
                </Text>
              </AppPressable>
            )
          })}
        </View>
      ) : null}

      {activeDraft.targets.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {activeDraft.targets.map((tp, idx) => {
            const active = idx === activeDraft.activeTargetIndex
            return (
              <AppPressable
                key={`${tp}-${idx}`}
                onPress={() => setDraft({ ...activeDraft, activeTargetIndex: idx })}
                style={{
                  backgroundColor: active ? 'rgba(255,255,255,0.12)' : colors.surface2,
                  borderColor: active ? 'rgba(255,255,255,0.22)' : colors.hairline,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                }}
              >
                <Text
                  style={[text.micro, tabular, { color: active ? colors.text : colors.textMuted, fontWeight: '600' }]}
                >
                  {`TP${idx + 1} ${formatPerpPrice(tp)}`}
                </Text>
              </AppPressable>
            )
          })}
        </View>
      ) : null}
    </View>
  ) : null

  const practiceSkip = (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <SecondaryButton
          disabled={actionBusy !== null || !ev?.marketSizing.ok}
          label={actionBusy === 'practice' ? 'Opening…' : 'Practice'}
          onPress={() => void handlePracticeOrSkip('practice')}
        />
      </View>
      <View style={{ flex: 1 }}>
        <SecondaryButton
          disabled={actionBusy !== null}
          label={actionBusy === 'skipped' ? 'Saving…' : 'Skip & track'}
          onPress={() => void handlePracticeOrSkip('skipped')}
        />
      </View>
    </View>
  )

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 52 }}>
        <AppPressable
          accessibilityLabel="Back"
          onPress={close}
          style={{ alignItems: 'center', height: 42, justifyContent: 'center', width: 42 }}
        >
          <ChevronLeft color={colors.text} size={24} />
        </AppPressable>
        <Text style={[text.headline, { color: colors.text }]}>Trade Lens</Text>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
          {ev ? (
            <AppPressable
              accessibilityLabel="Share setup"
              onPress={() => setShareOpen(true)}
              style={{ alignItems: 'center', height: 42, justifyContent: 'center', width: 42 }}
            >
              <Share2 color={colors.textMuted} size={19} />
            </AppPressable>
          ) : null}
          <AppPressable
            accessibilityLabel="Desktop Link and Inbox"
            onPress={() => router.push(ROUTES.lensInbox)}
            style={{ alignItems: 'center', height: 42, justifyContent: 'center', width: 42 }}
          >
            <Inbox color={colors.textMuted} size={20} />
          </AppPressable>
          <AppPressable
            accessibilityLabel="Lens journal"
            onPress={() => router.push(ROUTES.lensHistory)}
            style={{ alignItems: 'center', height: 42, justifyContent: 'center', width: 42 }}
          >
            <History color={colors.textMuted} size={20} />
          </AppPressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ gap: 14, paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!activeDraft ? (
          <GroupCard style={{ gap: 12 }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Paste a trade setup or scan a chart to check live entry, R:R, and sizing.
            </Text>
            <TextInput
              accessibilityLabel="Trade setup"
              multiline
              onChangeText={setRawInput}
              placeholder={'SOL LONG\nEntry 180 · TP 195 · SL 172'}
              placeholderTextColor={colors.textFaint}
              style={[
                text.body,
                {
                  backgroundColor: colors.surface2,
                  borderColor: colors.hairline,
                  borderRadius: 14,
                  borderWidth: 1,
                  color: colors.text,
                  minHeight: 104,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  textAlignVertical: 'top',
                },
              ]}
              value={rawInput}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  disabled={!rawInput.trim()}
                  label="Check setup"
                  loading={isBusyParsing}
                  onPress={() => void runParse({ text: rawInput })}
                />
              </View>
              <AppPressable
                accessibilityLabel="Read a chart screenshot"
                onPress={() => setCameraOpen(true)}
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.surface2,
                  borderColor: colors.hairline,
                  borderRadius: radius.button,
                  borderWidth: 1,
                  height: 54,
                  justifyContent: 'center',
                  paddingHorizontal: 16,
                }}
              >
                <Camera color={colors.text} size={20} />
              </AppPressable>
            </View>
            {activeParseError ? (
              <Text style={[text.caption, { color: colors.dangerFg }]}>{activeParseError}</Text>
            ) : null}
            {example && !rawInput.trim() ? (
              <TextButton
                label="Try a live SOL example"
                onPress={() => {
                  setRawInput(example)
                  void runParse({ text: example })
                }}
              />
            ) : null}
            <TextButton
              label={holdModeOpen ? 'Hide position sizing' : 'I already hold this · size SL & TP'}
              onPress={() => setHoldModeOpen((v) => !v)}
            />
            {holdModeOpen ? (
              <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 8, paddingTop: 10 }}>
                <Text style={[text.caption, { color: colors.textMuted }]}>
                  Compute exact stop-loss & take-profit for a spot or perp position you already hold.
                </Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {(['long', 'short'] as const).map((s) => (
                    <AppPressable
                      key={s}
                      onPress={() => setHoldSide(s)}
                      style={{
                        alignItems: 'center',
                        backgroundColor: holdSide === s ? colors.accentTint : colors.surface2,
                        borderColor: holdSide === s ? colors.accent : colors.hairline,
                        borderRadius: 10,
                        borderWidth: 1,
                        paddingVertical: 7,
                      }}
                      wrapperStyle={{ flex: 1 }}
                    >
                      <Text style={[text.micro, { color: holdSide === s ? colors.accent : colors.textMuted }]}>
                        {s === 'long' ? 'Long / Spot' : 'Short Perp'}
                      </Text>
                    </AppPressable>
                  ))}
                </View>
                <TextInput
                  autoCapitalize="characters"
                  onChangeText={setHoldSymbol}
                  placeholder="Symbol or mint (e.g. SOL)"
                  placeholderTextColor={colors.textFaint}
                  style={[
                    text.body,
                    {
                      backgroundColor: colors.surface2,
                      borderColor: colors.hairline,
                      borderRadius: 10,
                      borderWidth: 1,
                      color: colors.text,
                      height: 40,
                      paddingHorizontal: 10,
                    },
                  ]}
                  value={holdSymbol}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    keyboardType="decimal-pad"
                    onChangeText={setHoldEntry}
                    placeholder="Entry $"
                    placeholderTextColor={colors.textFaint}
                    style={[
                      text.body,
                      {
                        backgroundColor: colors.surface2,
                        borderColor: colors.hairline,
                        borderRadius: 10,
                        borderWidth: 1,
                        color: colors.text,
                        flex: 1,
                        height: 40,
                        paddingHorizontal: 10,
                      },
                    ]}
                    value={holdEntry}
                  />
                  <TextInput
                    keyboardType="decimal-pad"
                    onChangeText={setHoldQty}
                    placeholder="Quantity"
                    placeholderTextColor={colors.textFaint}
                    style={[
                      text.body,
                      {
                        backgroundColor: colors.surface2,
                        borderColor: colors.hairline,
                        borderRadius: 10,
                        borderWidth: 1,
                        color: colors.text,
                        flex: 1,
                        height: 40,
                        paddingHorizontal: 10,
                      },
                    ]}
                    value={holdQty}
                  />
                </View>
                <PrimaryButton
                  label="Build SL/TP plan"
                  loading={actionBusy === 'hold'}
                  onPress={() => void handleHeldPositionPlan()}
                />
              </View>
            ) : null}
          </GroupCard>
        ) : null}

        {activeDraft && activeWarnings.length > 0 ? (
          <View style={{ gap: 4 }}>
            {activeWarnings.map((w) => (
              <Text key={w} style={[text.micro, { color: colors.riskyFg }]}>
                {w}
              </Text>
            ))}
          </View>
        ) : null}

        {activeDraft && !ev ? (
          <GroupCard style={{ gap: 14 }}>
            {assetHeader}
            {evaluation.isError ? (
              <View style={{ gap: 6 }}>
                <Text style={[text.bodyStrong, { color: colors.dangerFg }]}>Could not check the live price</Text>
                <Text style={[text.caption, { color: colors.textMuted }]}>
                  {evaluation.error instanceof ApiError ? evaluation.error.message : 'Check your connection and retry.'}
                </Text>
                <TextButton label="Retry" onPress={() => void evaluation.refetch()} />
              </View>
            ) : (
              <View style={{ alignItems: 'center', paddingVertical: 16 }}>
                <PulseLoader color={colors.accent} />
              </View>
            )}
          </GroupCard>
        ) : null}

        {ev ? (
          <>
            <LensVerdictCard ev={ev} header={assetHeader} />

            {activeDraft && activeDraft.signalTimestampMs === null ? (
              <View
                style={{
                  alignItems: 'center',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingHorizontal: 2,
                }}
              >
                <Text style={[text.micro, { color: colors.textMuted }]}>Posted</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {(
                    [
                      { label: 'Now', ms: 0 },
                      { label: '15m', ms: 15 * 60_000 },
                      { label: '1h', ms: 60 * 60_000 },
                      { label: 'Today', ms: 6 * 3_600_000 },
                    ] as const
                  ).map((opt) => (
                    <AppPressable
                      key={opt.label}
                      onPress={() => setDraft({ ...activeDraft, signalTimestampMs: Date.now() - opt.ms })}
                      style={{
                        backgroundColor: colors.surface,
                        borderColor: colors.hairline,
                        borderRadius: 8,
                        borderWidth: 1,
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                      }}
                    >
                      <Text style={[text.micro, { color: colors.textMuted }]}>{opt.label}</Text>
                    </AppPressable>
                  ))}
                </View>
              </View>
            ) : null}

            {ev.planCheck ? (
              <LensPlanCheckCard fundingEstimate={ev.fundingEstimate} money={money} planCheck={ev.planCheck} />
            ) : null}

            {showSizing ? (
              <GroupCard style={{ gap: 12 }}>
                <Text style={[text.caption, { color: colors.textMuted }]}>Risk at stop loss</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {RISK_CHIPS.map((chip) => {
                    const active = !customRisk && riskBudgetUsd === chip
                    return (
                      <AppPressable
                        key={chip}
                        onPress={() => {
                          setCustomRisk('')
                          setRiskBudgetUsd(chip)
                        }}
                        style={{
                          alignItems: 'center',
                          backgroundColor: active ? 'rgba(255,255,255,0.12)' : colors.surface2,
                          borderColor: active ? 'rgba(255,255,255,0.22)' : colors.hairline,
                          borderRadius: 10,
                          borderWidth: 1,
                          height: 36,
                          justifyContent: 'center',
                        }}
                        wrapperStyle={{ flex: 1 }}
                      >
                        <Text
                          style={[
                            text.micro,
                            tabular,
                            { color: active ? colors.text : colors.textMuted, fontWeight: '600' },
                          ]}
                        >
                          {money(chip)}
                        </Text>
                      </AppPressable>
                    )
                  })}
                  <TextInput
                    accessibilityLabel="Custom amount"
                    keyboardType="decimal-pad"
                    onChangeText={setCustomRisk}
                    placeholder="Other"
                    placeholderTextColor={colors.textFaint}
                    style={[
                      text.micro,
                      tabular,
                      {
                        backgroundColor: colors.surface2,
                        borderColor: customRisk ? 'rgba(255,255,255,0.26)' : colors.hairline,
                        borderRadius: 10,
                        borderWidth: 1,
                        color: colors.text,
                        height: 36,
                        paddingHorizontal: 8,
                        textAlign: 'center',
                        width: 66,
                      },
                    ]}
                    value={customRisk}
                  />
                </View>

                {activeSizing?.ok && activeSizing.notionalUsd !== null ? (
                  <View style={{ gap: 8 }}>
                    <View style={{ alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>
                        {`Size ${money(activeSizing.notionalUsd)}`}
                        {ev.asset.activeVenue === 'perp' && activeSizing.safeLeverage
                          ? ` · ${activeSizing.safeLeverage}×`
                          : ''}
                      </Text>
                      {ev.asset.activeVenue === 'perp' && activeSizing.liquidationUsd ? (
                        <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                          {`Liq ${formatPerpPrice(activeSizing.liquidationUsd)}`}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                      {`If stopped out you lose ≈ ${money(activeSizing.expectedLossAtSlUsd ?? effectiveRisk)} (incl. fees) · TP +${
                        activeSizing.expectedGainAtTpUsd !== null ? money(activeSizing.expectedGainAtTpUsd) : '—'
                      }`}
                    </Text>
                    {grossRR !== null && activeSizing.netRR !== null ? (
                      <View
                        style={{
                          borderTopColor: colors.hairline,
                          borderTopWidth: 1,
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          paddingTop: 10,
                        }}
                      >
                        <View style={{ gap: 1 }}>
                          <Text style={[text.micro, { color: colors.textFaint }]}>Gross R:R</Text>
                          <Text style={[text.bodyStrong, tabular, { color: colors.textMuted }]}>
                            {`${grossRR.toFixed(2)}×`}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 1 }}>
                          <Text style={[text.micro, { color: colors.textFaint }]}>Net R:R</Text>
                          <Text style={[text.bodyStrong, tabular, { color: netRRColor }]}>
                            {`${activeSizing.netRR.toFixed(2)}×`}
                          </Text>
                        </View>
                      </View>
                    ) : null}
                    <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                      {costLine(activeSizing, money)}
                    </Text>
                  </View>
                ) : activeSizing?.reason ? (
                  <Text style={[text.caption, { color: colors.riskyFg }]}>{activeSizing.reason}</Text>
                ) : null}
              </GroupCard>
            ) : null}

            <View style={{ gap: 10 }}>
              {ev.lifecycle.status === 'incomplete' ? (
                <PrimaryButton label="Add stop loss" onPress={() => setEditOpen(true)} />
              ) : ev.lifecycle.status === 'already_played_out' ? (
                <PrimaryButton label="Check another setup" onPress={startOver} />
              ) : ev.lifecycle.status === 'waiting_for_entry' ? (
                <>
                  {ev.asset.activeVenue === 'perp' && ev.limitSizing?.ok && ev.math.entryRef !== null ? (
                    <PrimaryButton
                      disabled={!execute?.onLimitExecute}
                      label={`Limit at ${formatPerpPrice(ev.math.entryRef)} · ${money(ev.limitSizing.marginUsd ?? 0)}`}
                      loading={execute?.busyLabel === 'limit'}
                      onPress={() => execute?.onLimitExecute?.(ev)}
                    />
                  ) : null}
                  {ev.math.entryBand ? (
                    <SecondaryButton
                      disabled={actionBusy !== null}
                      label={actionBusy === 'watch' ? 'Setting watch…' : 'Watch entry zone'}
                      onPress={() => void handleWatchEntry()}
                    />
                  ) : null}
                  {practiceSkip}
                  {activeDraft ? (
                    <TextButton
                      label={`Enter now at ${formatPerpPrice(ev.asset.priceUsd)} (re-size from live price)`}
                      onPress={() => setDraft({ ...activeDraft, entry: null })}
                    />
                  ) : null}
                </>
              ) : ev.lifecycle.status === 'late_drifted' &&
                ev.lifecycle.canLimitAtOriginalEntry &&
                ev.asset.activeVenue === 'perp' &&
                ev.limitSizing?.ok &&
                ev.math.entryRef !== null ? (
                <>
                  <PrimaryButton
                    disabled={!execute?.onLimitExecute}
                    label={`Limit at ${formatPerpPrice(ev.math.entryRef)} · ${money(ev.limitSizing.marginUsd ?? 0)}`}
                    loading={execute?.busyLabel === 'limit'}
                    onPress={() => execute?.onLimitExecute?.(ev)}
                  />
                  {ev.math.entryBand ? (
                    <SecondaryButton
                      disabled={actionBusy !== null}
                      label={actionBusy === 'watch' ? 'Setting watch…' : 'Watch entry zone'}
                      onPress={() => void handleWatchEntry()}
                    />
                  ) : null}
                  {practiceSkip}
                  {ev.marketSizing.ok && !ev.planCheck?.tradeNowBlocked ? (
                    <TextButton
                      label={`Enter now at ${formatPerpPrice(ev.asset.priceUsd)} anyway`}
                      onPress={() => void handleApprovedMarketExecute()}
                    />
                  ) : null}
                </>
              ) : (
                <>
                  {ev.marketSizing.ok ? (
                    <PrimaryButton
                      disabled={!execute?.onMarketExecute || Boolean(ev.planCheck?.tradeNowBlocked)}
                      label={
                        ev.planCheck?.tradeNowBlocked
                          ? 'Trade now blocked by Plan Check'
                          : `Review ${ev.draft.side === 'long' ? 'long' : 'short'} · ${money(
                              ev.asset.activeVenue === 'perp'
                                ? (ev.marketSizing.marginUsd ?? 0)
                                : (ev.marketSizing.notionalUsd ?? 0),
                            )}`
                      }
                      loading={execute?.busyLabel === 'market' || actionBusy === 'approve'}
                      onPress={() => void handleApprovedMarketExecute()}
                    />
                  ) : null}
                  {ev.asset.activeVenue === 'spot' && ev.draft.targets.length > 1 ? (
                    <SecondaryButton
                      disabled={actionBusy !== null}
                      label={`Set alerts for ${ev.draft.targets.length - 1} extra target(s)`}
                      onPress={() => void handleExtraTargetAlerts()}
                    />
                  ) : null}
                  {practiceSkip}
                </>
              )}
              {ev.lifecycle.status !== 'already_played_out' ? (
                <TextButton label="Check another setup" onPress={startOver} />
              ) : null}
            </View>
          </>
        ) : null}
      </ScrollView>

      {activeDraft ? (
        <LensEditModal
          draft={activeDraft}
          key={JSON.stringify(activeDraft)}
          onClose={() => setEditOpen(false)}
          onSave={setDraft}
          visible={editOpen}
        />
      ) : null}
      <LensCameraModal
        onCapture={(base64) => void runParse({ imageBase64: base64, mimeType: 'image/jpeg' })}
        onClose={() => setCameraOpen(false)}
        visible={cameraOpen}
      />
      <LensPerpReceiptModal
        key={execute.receipt?.kind === 'review' ? execute.receipt.quote.requestId : 'receipt'}
        onClose={execute.closeReceipt}
        onConfirm={(q) => void execute.confirmPerp(q)}
        state={execute.receipt}
      />
      {ev ? (
        <LensShareCardModal ev={ev} onClose={() => setShareOpen(false)} token={session?.token} visible={shareOpen} />
      ) : null}
    </Screen>
  )
}
