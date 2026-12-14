import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Camera, ChevronLeft, History, Pencil, Share2 } from 'lucide-react-native'
import { useState } from 'react'
import { Alert, ScrollView, Share, Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import {
  createLensShare,
  evaluateLensSetup,
  fetchLensShare,
  parseLensSignal,
  recordLensJournal,
} from '@/features/lens/data-access/lens-api'
import { LensCameraModal, LensEditModal } from '@/features/lens/ui/lens-edit-modal'
import { LensPerpReceiptModal } from '@/features/lens/ui/lens-perp-receipt-modal'
import { LensVerdictCard } from '@/features/lens/ui/lens-verdict-card'
import { useLensExecute } from '@/features/lens/use-lens-execute'
import { formatPerpPrice } from '@/features/perps/perp-format'
import { $perpMode } from '@/features/perps/perp-mode-store'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import type { LensDraftView, LensVenue } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { useMoney } from '@/shared/use-money'

const EXAMPLE_SIGNAL = `SOL LONG
Entry: $100
Target: $110
Stop loss: $95`

const RISK_CHIPS = [5, 10, 25, 50] as const

export function LensFeature() {
  const router = useRouter()
  const execute = useLensExecute()
  const params = useLocalSearchParams<{ id?: string; text?: string }>()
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
  const [actionBusy, setActionBusy] = useState<string | null>(null)

  const sharedId = typeof params.id === 'string' && params.id.trim() ? params.id.trim() : null
  const incomingText = typeof params.text === 'string' && params.text.trim() ? params.text.trim() : null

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

  const activeDraft = draft ?? sharedQuery.data?.snapshot.draft ?? paramParseQuery.data?.draft ?? null
  const activeWarnings = draft ? warnings : (paramParseQuery.data?.warnings ?? [])
  const activeParseError =
    parseError ??
    (sharedQuery.error instanceof ApiError
      ? sharedQuery.error.message
      : paramParseQuery.error instanceof ApiError
        ? paramParseQuery.error.message
        : null)
  const isBusyParsing = parsing || sharedQuery.isFetching || paramParseQuery.isFetching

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
        )
      } else {
        Alert.alert(
          'Skipped & tracking',
          'Pulse will watch this setup for 48 hours and notify you whether skipping saved you money.',
        )
      }
    } catch (error) {
      Alert.alert('Action failed', error instanceof ApiError ? error.message : 'Please try again.')
    } finally {
      setActionBusy(null)
    }
  }

  async function shareSetup() {
    if (!activeDraft) return
    try {
      const snap = await createLensShare(activeDraft, session?.token)
      const entryTxt =
        activeDraft.entry === null
          ? 'Market'
          : Array.isArray(activeDraft.entry)
            ? `$${activeDraft.entry[0]}–$${activeDraft.entry[1]}`
            : `$${activeDraft.entry}`
      const tpTxt = activeDraft.targets.map((t) => `$${t}`).join(' / ')
      const slTxt = activeDraft.stopLoss !== null ? `$${activeDraft.stopLoss}` : 'None'
      await Share.share({
        message: `${snap.symbol} ${activeDraft.side.toUpperCase()} · Pulse Trade Lens\nEntry: ${entryTxt} | TP: ${tpTxt} | SL: ${slTxt}\nCheck live R:R in Pulse: ${snap.deepLink}`,
      })
    } catch (error) {
      Alert.alert('Could not share', error instanceof ApiError ? error.message : 'Please try again.')
    }
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.trade))

  const activeSizing =
    ev?.lifecycle.status === 'late_drifted' && ev.limitSizing?.ok ? ev.limitSizing : (ev?.marketSizing ?? null)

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
          {activeDraft ? (
            <AppPressable
              accessibilityLabel="Share setup"
              onPress={() => void shareSetup()}
              style={{ alignItems: 'center', height: 42, justifyContent: 'center', width: 42 }}
            >
              <Share2 color={colors.textMuted} size={19} />
            </AppPressable>
          ) : null}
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
        <GroupCard style={{ gap: 10 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.label, { color: colors.textMuted }]}>Import trading setup</Text>
            <AppPressable
              onPress={() => {
                setRawInput(EXAMPLE_SIGNAL)
                void runParse({ text: EXAMPLE_SIGNAL })
              }}
              style={{
                backgroundColor: colors.surface3,
                borderRadius: radius.pill,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text style={[text.micro, { color: colors.accent }]}>Try SOL example</Text>
            </AppPressable>
          </View>

          <TextInput
            accessibilityLabel="Signal message input"
            multiline
            onChangeText={setRawInput}
            placeholder="Paste any Telegram, WhatsApp, or X trading setup (e.g. SOL LONG Entry $100 TP $110 SL $95)…"
            placeholderTextColor={colors.textFaint}
            style={[
              text.body,
              {
                backgroundColor: colors.surface2,
                borderColor: colors.hairline,
                borderRadius: radius.chip,
                borderWidth: 1,
                color: colors.text,
                minHeight: 82,
                paddingHorizontal: 12,
                paddingVertical: 10,
                textAlignVertical: 'top',
              },
            ]}
            value={rawInput}
          />

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                disabled={!rawInput.trim()}
                label="Validate setup"
                loading={isBusyParsing}
                onPress={() => void runParse({ text: rawInput })}
              />
            </View>
            <AppPressable
              accessibilityLabel="Snap chart screenshot"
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

          {activeParseError ? <Text style={[text.caption, { color: colors.dangerFg }]}>{activeParseError}</Text> : null}
          {activeWarnings.map((w) => (
            <Text key={w} style={[text.micro, { color: colors.riskyFg }]}>
              {w}
            </Text>
          ))}
        </GroupCard>

        {activeDraft ? (
          <GroupCard style={{ gap: 10 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                <TokenAvatar
                  imageUrl={ev?.asset.imageUrl ?? null}
                  size={36}
                  symbol={ev?.asset.symbol ?? activeDraft.symbolOrMint}
                />
                <View>
                  <Text style={[text.bodyStrong, { color: colors.text }]}>
                    {`${ev?.asset.symbol ?? activeDraft.symbolOrMint} · ${activeDraft.side.toUpperCase()}`}
                  </Text>
                  <Text style={[text.micro, { color: colors.textMuted }]}>
                    {ev?.asset.activeVenue === 'perp' ? 'Phoenix Perp · 1-tap TP/SL' : 'Jupiter Spot'}
                  </Text>
                </View>
              </View>

              <AppPressable
                accessibilityLabel="Edit parsed levels"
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
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {ev.asset.availableVenues.map((v) => {
                  const active = ev.asset.activeVenue === v
                  return (
                    <AppPressable
                      key={v}
                      onPress={() => setVenuePref(v)}
                      style={{
                        backgroundColor: active ? colors.accentTint : colors.surface2,
                        borderColor: active ? colors.accent : colors.hairline,
                        borderRadius: radius.pill,
                        borderWidth: 1,
                        paddingHorizontal: 12,
                        paddingVertical: 5,
                      }}
                    >
                      <Text style={[text.micro, { color: active ? colors.safeFg : colors.textMuted }]}>
                        {v === 'perp' ? 'Phoenix Perp (1-sig TP/SL)' : 'Jupiter Spot'}
                      </Text>
                    </AppPressable>
                  )
                })}
              </View>
            ) : null}

            {activeDraft.targets.length > 1 ? (
              <View style={{ alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <Text style={[text.micro, { color: colors.textFaint }]}>Target:</Text>
                {activeDraft.targets.map((tp, idx) => {
                  const active = idx === activeDraft.activeTargetIndex
                  return (
                    <AppPressable
                      key={`${tp}-${idx}`}
                      onPress={() => setDraft({ ...activeDraft, activeTargetIndex: idx })}
                      style={{
                        backgroundColor: active ? colors.safeBg : colors.surface2,
                        borderColor: active ? colors.accent : colors.hairline,
                        borderRadius: radius.pill,
                        borderWidth: 1,
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                      }}
                    >
                      <Text style={[text.micro, tabular, { color: active ? colors.safeFg : colors.textMuted }]}>
                        {`TP${idx + 1} ${formatPerpPrice(tp)}`}
                      </Text>
                    </AppPressable>
                  )
                })}
              </View>
            ) : null}
          </GroupCard>
        ) : null}

        {activeDraft && evaluation.isPending ? (
          <GroupCard style={{ alignItems: 'center', paddingVertical: 24 }}>
            <PulseLoader color={colors.accent} />
          </GroupCard>
        ) : null}

        {activeDraft && evaluation.isError ? (
          <GroupCard style={{ gap: 8 }}>
            <Text style={[text.bodyStrong, { color: colors.dangerFg }]}>Could not validate against live market</Text>
            <Text style={[text.caption, { color: colors.textMuted }]}>
              {evaluation.error instanceof ApiError ? evaluation.error.message : 'Check your connection and retry.'}
            </Text>
            <TextButton label="Retry" onPress={() => void evaluation.refetch()} />
          </GroupCard>
        ) : null}

        {ev ? (
          <>
            <LensVerdictCard ev={ev} />

            <GroupCard style={{ gap: 12 }}>
              <Text style={[text.label, { color: colors.textMuted }]}>Max risk budget on this trade</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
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
                        backgroundColor: active ? colors.accentTint : colors.surface2,
                        borderColor: active ? colors.accent : colors.hairline,
                        borderRadius: radius.chip,
                        borderWidth: 1,
                        height: 38,
                        justifyContent: 'center',
                      }}
                      wrapperStyle={{ flex: 1 }}
                    >
                      <Text style={[text.label, tabular, { color: active ? colors.safeFg : colors.text }]}>
                        {money(chip)}
                      </Text>
                    </AppPressable>
                  )
                })}
                <TextInput
                  accessibilityLabel="Custom risk USD"
                  keyboardType="decimal-pad"
                  onChangeText={setCustomRisk}
                  placeholder="Custom $"
                  placeholderTextColor={colors.textFaint}
                  style={[
                    text.caption,
                    tabular,
                    {
                      backgroundColor: colors.surface2,
                      borderColor: customRisk ? colors.accent : colors.hairline,
                      borderRadius: radius.chip,
                      borderWidth: 1,
                      color: colors.text,
                      height: 38,
                      paddingHorizontal: 10,
                      width: 82,
                    },
                  ]}
                  value={customRisk}
                />
              </View>

              {activeSizing?.ok && activeSizing.notionalUsd !== null ? (
                <View
                  style={{
                    backgroundColor: colors.surface2,
                    borderRadius: radius.chip,
                    gap: 6,
                    padding: 12,
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={[text.caption, { color: colors.textMuted }]}>Safe position size</Text>
                    <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>
                      {money(activeSizing.notionalUsd)}
                    </Text>
                  </View>
                  {ev.asset.activeVenue === 'perp' && activeSizing.marginUsd !== null ? (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={[text.micro, { color: colors.textFaint }]}>Margin × safe leverage</Text>
                      <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                        {`${money(activeSizing.marginUsd)} × ${activeSizing.safeLeverage ?? 1}x${
                          activeSizing.liquidationUsd ? ` (Liq ${formatPerpPrice(activeSizing.liquidationUsd)})` : ''
                        }`}
                      </Text>
                    </View>
                  ) : null}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={[text.micro, { color: colors.textFaint }]}>If SL hits / If TP hits</Text>
                    <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                      {`−${money(activeSizing.expectedLossAtSlUsd ?? effectiveRisk)} / +${
                        activeSizing.expectedGainAtTpUsd !== null ? money(activeSizing.expectedGainAtTpUsd) : '—'
                      }`}
                    </Text>
                  </View>
                </View>
              ) : (
                <Text style={[text.caption, { color: colors.riskyFg }]}>
                  {activeSizing?.reason ?? 'Set a stop-loss to compute safe position size.'}
                </Text>
              )}
            </GroupCard>

            <View style={{ gap: 10 }}>
              {ev.lifecycle.status === 'incomplete' ? (
                <PrimaryButton label="Add stop-loss to unlock trade" onPress={() => setEditOpen(true)} />
              ) : ev.lifecycle.status === 'late_drifted' &&
                ev.lifecycle.canLimitAtOriginalEntry &&
                ev.asset.activeVenue === 'perp' &&
                ev.limitSizing?.ok &&
                ev.math.entryRef !== null ? (
                <>
                  <PrimaryButton
                    disabled={!execute?.onLimitExecute}
                    label={`Set limit at ${formatPerpPrice(ev.math.entryRef)} · ${money(ev.limitSizing.marginUsd ?? 0)}`}
                    loading={execute?.busyLabel === 'limit'}
                    onPress={() => execute?.onLimitExecute?.(ev)}
                  />
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <SecondaryButton
                        disabled={actionBusy !== null}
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
                  {ev.marketSizing.ok && execute?.onMarketExecute ? (
                    <TextButton
                      label={`Trade at ${formatPerpPrice(ev.asset.priceUsd)} anyway (${
                        ev.math.currentRR !== null ? `${ev.math.currentRR.toFixed(2)}x R:R` : 'low R:R'
                      })`}
                      onPress={() => execute.onMarketExecute?.(ev)}
                    />
                  ) : null}
                </>
              ) : (
                <>
                  {ev.marketSizing.ok && ev.lifecycle.status !== 'already_played_out' ? (
                    <PrimaryButton
                      disabled={!execute?.onMarketExecute}
                      label={`Review ${ev.draft.side} · ${money(
                        ev.asset.activeVenue === 'perp'
                          ? (ev.marketSizing.marginUsd ?? 0)
                          : (ev.marketSizing.notionalUsd ?? 0),
                      )}`}
                      loading={execute?.busyLabel === 'market'}
                      onPress={() => execute?.onMarketExecute?.(ev)}
                    />
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <SecondaryButton
                        disabled={actionBusy !== null || !ev.marketSizing.ok}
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
                </>
              )}
            </View>

            <Text style={[text.micro, { color: colors.textFaint, fontFamily: fonts.regular, textAlign: 'center' }]}>
              Data by CoinGecko · Not financial advice
            </Text>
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
    </Screen>
  )
}
