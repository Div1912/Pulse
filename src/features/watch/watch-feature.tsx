import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { AlertTriangle, ChevronLeft, Clock, Lock, ShieldCheck, Square, Timer } from 'lucide-react-native'
import { useState } from 'react'
import { Alert, ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { formatPerpPrice } from '@/features/perps/perp-format'
import { getWatchCapabilities, openLiveUpdateSettings } from '@/features/watch/lock-screen-watch'
import { useWatch } from '@/features/watch/use-watch'
import { watchRouteFor } from '@/features/watch/watch-api'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import type { WatchCandidate, WatchDurationMin, WatchSession } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { useMoney } from '@/shared/use-money'

const DURATIONS: readonly Choice<WatchDurationMin>[] = [
  { id: '15', label: '15m', value: 15 },
  { id: '60', label: '1h', value: 60 },
  { id: '240', label: '4h', value: 240 },
]

function formatLeft(expiresAt: number): string {
  const min = Math.max(0, Math.ceil((expiresAt - Date.now()) / 60_000))
  if (min <= 0) return 'Ending…'
  if (min < 60) return `${min}m left`
  const h = Math.floor(min / 60)
  const rem = min % 60
  return rem === 0 ? `${h}h left` : `${h}h ${rem}m left`
}

function kindBadge(kind: WatchSession['target']['kind']): { bg: string; fg: string; label: string } {
  if (kind === 'perp') return { bg: colors.accentTint, fg: colors.accent, label: 'Perp' }
  if (kind === 'practice_perp') return { bg: colors.cyanTint, fg: colors.cyan, label: 'Practice Perp' }
  if (kind === 'practice_spot') return { bg: colors.cyanTint, fg: colors.cyan, label: 'Practice Spot' }
  if (kind === 'lens_track') return { bg: colors.violetTint, fg: colors.violet, label: 'Skip & Track' }
  return { bg: colors.surface2, fg: colors.textMuted, label: 'Spot' }
}

function MetricPill({ label, tone }: { label: string; tone?: 'danger' | 'neutral' | 'safe' | 'warn' }) {
  const bg =
    tone === 'danger'
      ? colors.downTint
      : tone === 'warn'
        ? colors.riskyBg
        : tone === 'safe'
          ? colors.upTint
          : colors.surface2
  const fg =
    tone === 'danger'
      ? colors.dangerFg
      : tone === 'warn'
        ? colors.riskyFg
        : tone === 'safe'
          ? colors.safeFg
          : colors.textMuted
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 }}>
      <Text style={[text.micro, tabular, { color: fg, fontFamily: fonts.semibold }]}>{label}</Text>
    </View>
  )
}

function DistanceRow({ s }: { s: WatchSession['snapshot'] }) {
  if (s.slDistancePct === null && s.tpDistancePct === null && s.liqDistancePct === null) return null
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {s.slDistancePct !== null ? (
        <MetricPill
          label={s.slDistancePct <= 0 ? 'SL hit' : `SL ${s.slDistancePct.toFixed(1)}%`}
          tone={s.nearSl ? 'danger' : 'neutral'}
        />
      ) : null}
      {s.tpDistancePct !== null ? (
        <MetricPill
          label={s.tpDistancePct <= 0 ? 'TP hit' : `TP ${s.tpDistancePct.toFixed(1)}%`}
          tone={s.nearTp ? 'safe' : 'neutral'}
        />
      ) : null}
      {s.liqDistancePct !== null ? (
        <MetricPill
          label={s.liqDistancePct <= 0 ? 'LIQ zone' : `Liq ${s.liqDistancePct.toFixed(1)}%`}
          tone={s.nearLiq ? 'danger' : 'neutral'}
        />
      ) : null}
    </View>
  )
}

export function WatchFeature() {
  const router = useRouter()
  const session = useStore($session)
  const money = useMoney()
  const signedIn = session !== null && !session.user.local && isBackendConfigured
  const { query, start, stop } = useWatch()
  const [duration, setDuration] = useState<WatchDurationMin>(60)

  const caps = useQuery({
    queryFn: getWatchCapabilities,
    queryKey: ['watch-capabilities'],
  })

  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))

  const fmtSigned = (n: number | null) => {
    if (n === null || !Number.isFinite(n)) return null
    return `${n >= 0 ? '+' : '−'}${money(Math.abs(n))}`
  }

  function startCandidate(c: WatchCandidate) {
    start.mutate(
      { durationMin: duration, kind: c.target.kind, targetId: c.target.targetId },
      {
        onError: (err) =>
          Alert.alert('Couldn’t start Trade Watch', err instanceof ApiError ? err.message : 'Please try again.'),
      },
    )
  }

  const data = query.data
  const active = data?.active ?? []
  const candidates = data?.candidates ?? []
  const recent = data?.recent ?? []

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 54 }}>
        <AppPressable
          accessibilityLabel="Back"
          onPress={close}
          style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }}
        >
          <ChevronLeft color={colors.text} size={24} />
        </AppPressable>
        <Text style={[text.headline, { color: colors.text }]}>Trade Watch</Text>
        <View style={{ width: 44 }} />
      </View>

      {!signedIn ? (
        <GroupCard style={{ gap: 10, marginTop: 12 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Sign in to monitor trades on your lock screen</Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            Track active perp, spot, practice, and Skip & Track positions without keeping Pulse open.
          </Text>
          <PrimaryButton label="Sign up or sign in" onPress={() => router.push(ROUTES.start)} />
        </GroupCard>
      ) : (
        <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
          <GroupCard style={{ gap: 10 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.accentTint,
                  borderRadius: 12,
                  height: 36,
                  justifyContent: 'center',
                  width: 36,
                }}
              >
                <Lock color={colors.accent} size={18} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[text.bodyStrong, { color: colors.text }]}>
                  {caps.data?.supportsAndroid16LiveUpdates && caps.data.nativeModuleAvailable
                    ? caps.data.canPostPromotedNotifications
                      ? 'Android 16 Live Updates active'
                      : 'Android 16 Live Updates supported'
                    : 'Lock-screen notification + Widget mode'}
                </Text>
                <Text style={[text.micro, { color: colors.textMuted }]}>
                  {caps.data?.supportsAndroid16LiveUpdates && caps.data.nativeModuleAvailable
                    ? caps.data.canPostPromotedNotifications
                      ? 'Shows live countdown, P&L, and distance bars directly on your lock screen.'
                      : 'Allow Live Updates in Settings, or Pulse will use ongoing notifications + widget.'
                    : 'Unsupported OS / dev build fallback: uses live-updating lock-screen alerts and the Pulse widget.'}
                </Text>
              </View>
            </View>
            {caps.data?.supportsAndroid16LiveUpdates &&
            caps.data.nativeModuleAvailable &&
            !caps.data.canPostPromotedNotifications ? (
              <SecondaryButton label="Allow Android 16 Live Updates" onPress={openLiveUpdateSettings} />
            ) : null}
          </GroupCard>

          <GroupCard style={{ gap: 8 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
              <Timer color={colors.textMuted} size={14} />
              <Text style={[text.caption, { color: colors.textMuted }]}>Monitoring session window</Text>
            </View>
            <ChoiceChips choices={DURATIONS} onChange={setDuration} value={duration} />
            <Text style={[text.micro, { color: colors.textFaint }]}>
              Monitoring runs only for your chosen window and ends automatically.
            </Text>
          </GroupCard>

          {query.isPending ? (
            <View style={{ alignItems: 'center', paddingVertical: 28 }}>
              <PulseLoader color={colors.accent} />
            </View>
          ) : (
            <>
              {active.length > 0 ? (
                <View style={{ gap: 10 }}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={[text.label, { color: colors.textMuted }]}>
                      Active on lock screen ({active.length})
                    </Text>
                    {active.length > 1 ? <TextButton label="Stop all" onPress={() => stop.mutate('all')} /> : null}
                  </View>
                  {active.map((w) => {
                    const badge = kindBadge(w.target.kind)
                    const pnlText = fmtSigned(w.snapshot.pnlUsd)
                    const nav = watchRouteFor(w.target)
                    return (
                      <GroupCard key={w.id} style={{ gap: 10 }}>
                        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                          <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8 }}>
                            <Text style={[text.bodyStrong, { color: colors.text }]}>
                              {`${w.target.symbol}${w.target.side !== 'spot' ? ` ${w.target.side.toUpperCase()}` : ''}`}
                            </Text>
                            <View
                              style={{
                                backgroundColor: badge.bg,
                                borderRadius: radius.pill,
                                paddingHorizontal: 8,
                                paddingVertical: 2,
                              }}
                            >
                              <Text style={[text.micro, { color: badge.fg }]}>{badge.label}</Text>
                            </View>
                          </View>
                          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
                            <Clock color={colors.accent} size={12} />
                            <Text style={[text.micro, tabular, { color: colors.accent }]}>
                              {formatLeft(w.expiresAt)}
                            </Text>
                          </View>
                        </View>

                        <View style={{ alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={[text.body, tabular, { color: colors.textMuted }]}>
                            Price {formatPerpPrice(w.snapshot.markPrice)}
                          </Text>
                          <Text
                            style={[
                              text.title,
                              tabular,
                              { color: (w.snapshot.pnlUsd ?? 0) >= 0 ? colors.up : colors.down },
                            ]}
                          >
                            {pnlText ?? '—'}
                            {w.snapshot.pnlPct !== null
                              ? ` (${w.snapshot.pnlPct >= 0 ? '+' : '−'}${Math.abs(w.snapshot.pnlPct).toFixed(1)}%)`
                              : ''}
                          </Text>
                        </View>

                        <DistanceRow s={w.snapshot} />

                        {w.snapshot.fundingWarning ? (
                          <View
                            style={{
                              alignItems: 'center',
                              backgroundColor: colors.riskyBg,
                              borderRadius: radius.chip,
                              flexDirection: 'row',
                              gap: 6,
                              paddingHorizontal: 10,
                              paddingVertical: 6,
                            }}
                          >
                            <AlertTriangle color={colors.riskyFg} size={14} />
                            <Text style={[text.micro, { color: colors.riskyFg, flex: 1 }]}>
                              {w.snapshot.fundingWarning}
                            </Text>
                          </View>
                        ) : null}

                        <View style={{ flexDirection: 'row', gap: 10 }}>
                          <View style={{ flex: 1 }}>
                            <PrimaryButton
                              label={w.target.kind === 'lens_track' ? 'Open setup' : 'Review / Close'}
                              onPress={() => router.push(nav.route)}
                            />
                          </View>
                          <AppPressable
                            accessibilityLabel={`Stop watching ${w.target.symbol}`}
                            onPress={() => stop.mutate(w.id)}
                            style={{
                              alignItems: 'center',
                              backgroundColor: colors.surface2,
                              borderRadius: radius.button,
                              flexDirection: 'row',
                              gap: 6,
                              justifyContent: 'center',
                              paddingHorizontal: 14,
                            }}
                          >
                            <Square color={colors.dangerFg} size={14} />
                            <Text style={[text.label, { color: colors.dangerFg }]}>Stop</Text>
                          </AppPressable>
                        </View>
                      </GroupCard>
                    )
                  })}
                </View>
              ) : null}

              <View style={{ gap: 8 }}>
                <Text style={[text.label, { color: colors.textMuted }]}>Select a trade or setup to monitor</Text>
                {candidates.length === 0 ? (
                  <GroupCard style={{ gap: 10 }}>
                    <Text style={[text.bodyStrong, { color: colors.text }]}>Nothing open to monitor yet</Text>
                    <Text style={[text.caption, { color: colors.textMuted }]}>
                      Open a real or practice Perp, buy a Spot position, or tap Skip & Track on a Trade Lens setup to
                      watch it from your lock screen.
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <SecondaryButton label="Perps" onPress={() => router.push(ROUTES.perps)} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <SecondaryButton label="Trade Lens" onPress={() => router.push(ROUTES.lens)} />
                      </View>
                    </View>
                  </GroupCard>
                ) : (
                  candidates.map((c) => {
                    const badge = kindBadge(c.target.kind)
                    const pnlText = fmtSigned(c.snapshot.pnlUsd)
                    const watching = c.activeWatchId !== null
                    return (
                      <GroupCard key={`${c.target.kind}:${c.target.targetId}`} style={{ gap: 10 }}>
                        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                          <View style={{ flex: 1, gap: 2 }}>
                            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                              <Text style={[text.bodyStrong, { color: colors.text }]}>
                                {`${c.target.symbol}${c.target.side !== 'spot' ? ` ${c.target.side.toUpperCase()}` : ''}`}
                              </Text>
                              <View
                                style={{
                                  backgroundColor: badge.bg,
                                  borderRadius: radius.pill,
                                  paddingHorizontal: 8,
                                  paddingVertical: 2,
                                }}
                              >
                                <Text style={[text.micro, { color: badge.fg }]}>{badge.label}</Text>
                              </View>
                            </View>
                            <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                              {`${c.target.subtitle ?? 'Position'} · Now ${formatPerpPrice(c.snapshot.markPrice)}`}
                            </Text>
                          </View>
                          {pnlText ? (
                            <Text
                              style={[
                                text.bodyStrong,
                                tabular,
                                { color: (c.snapshot.pnlUsd ?? 0) >= 0 ? colors.up : colors.down },
                              ]}
                            >
                              {pnlText}
                            </Text>
                          ) : null}
                        </View>
                        <DistanceRow s={c.snapshot} />
                        {c.snapshot.fundingWarning ? (
                          <Text style={[text.micro, { color: colors.riskyFg }]}>{c.snapshot.fundingWarning}</Text>
                        ) : null}
                        {watching && c.activeWatchId ? (
                          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                              <ShieldCheck color={colors.accent} size={15} />
                              <Text style={[text.caption, { color: colors.accent }]}>Active on lock screen</Text>
                            </View>
                            <TextButton label={`Renew ${duration}m`} onPress={() => startCandidate(c)} />
                          </View>
                        ) : (
                          <PrimaryButton
                            label={`Watch for ${duration === 60 ? '1h' : duration === 240 ? '4h' : '15m'}`}
                            loading={start.isPending}
                            onPress={() => startCandidate(c)}
                          />
                        )}
                      </GroupCard>
                    )
                  })
                )}
              </View>

              {recent.length > 0 ? (
                <View style={{ gap: 8 }}>
                  <Text style={[text.label, { color: colors.textMuted }]}>Recently ended</Text>
                  {recent.map((r) => (
                    <GroupCard key={r.id} style={{ gap: 4 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={[text.bodyStrong, { color: colors.text }]}>{r.snapshot.title}</Text>
                      </View>
                      <Text style={[text.micro, { color: colors.textFaint }]}>{r.snapshot.body}</Text>
                    </GroupCard>
                  ))}
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      )}
    </Screen>
  )
}
