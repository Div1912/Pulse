import { useStore } from '@nanostores/react'
import { FlashList } from '@shopify/flash-list'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { ChevronLeft } from 'lucide-react-native'
import { memo } from 'react'
import { Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { fetchLensJournal } from '@/features/lens/data-access/lens-api'
import { formatPerpPrice } from '@/features/perps/perp-format'
import { WatchTogglePill } from '@/features/watch/watch-button'
import { api, isBackendConfigured } from '@/shared/api/client'
import type { LensCallerScore, LensJournalEntry, WeeklyDisciplineReport } from '@/shared/api/types'
import { timeAgo } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { useMoney } from '@/shared/use-money'

type RowItem =
  | { kind: 'section'; id: string; title: string }
  | { kind: 'caller'; id: string; caller: LensCallerScore }
  | { kind: 'entry'; id: string; entry: LensJournalEntry }

function legLabel(leg: LensJournalEntry['arrivalPlan'], pnlText: string | null): string {
  const gross = pnlText ? ` ${pnlText} gross` : ''
  if (leg.state === 'pending') return 'Watching…'
  if (leg.state === 'not_triggered') return 'No fill'
  if (leg.state === 'tp') return pnlText ? `TP (${gross.trim()})` : 'Hit TP'
  if (leg.state === 'sl') {
    const label = leg.ambiguous ? 'SL assumed' : 'SL'
    return pnlText ? `${label} (${gross.trim()})` : label
  }
  return pnlText ? `48h (${gross.trim()})` : '48h end'
}

/** What happened to a setup the user is not in: which level hit first, how far price ran, what it would have paid. */
function TrackBlock({
  entry,
  formatSigned,
}: {
  entry: LensJournalEntry
  formatSigned: (n: number | null) => string | null
}) {
  const track = entry.track
  if (!track || entry.decision === 'limit') return null

  const leg = entry.arrivalPlan
  const hitAt = leg.atMs ? timeAgo(new Date(leg.atMs).toISOString()) : null
  const status =
    leg.state === 'tp'
      ? { color: colors.safeFg, label: `Target hit first${hitAt ? ` · ${hitAt}` : ''}` }
      : leg.state === 'sl'
        ? { color: colors.dangerFg, label: `Stop loss hit first${hitAt ? ` · ${hitAt}` : ''}` }
        : leg.state === 'pending'
          ? { color: colors.textMuted, label: 'Watching · neither level hit yet' }
          : { color: colors.textMuted, label: 'Neither level hit in 48h' }

  // Entries tracked before costs were recorded have no net figure at all (undefined, not null).
  const net = track.hypotheticalNetUsd ?? null
  const gross = track.hypotheticalUsd ?? null
  // Lead with the estimated net figure when costs were known; the gross one stays visible next to it.
  const lead = net !== null && track.pnlBasis === 'estimated_net' ? net : gross
  const leadColor = lead === null ? colors.textMuted : lead >= 0 ? colors.safeFg : colors.dangerFg
  const basis = net !== null && track.pnlBasis === 'estimated_net' ? 'est. after costs' : 'before costs'
  const who = entry.decision === 'skipped' ? "If you'd taken it" : 'Plan from import'
  const ambiguous = leg.ambiguous === true

  return (
    <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 6, paddingTop: 10 }}>
      <Text style={[text.caption, { color: status.color }]}>{status.label}</Text>
      {ambiguous ? (
        <Text style={[text.micro, { color: colors.riskyFg }]}>
          Both levels were hit in the same 1 minute candle, so the order is unknown. Stop loss is assumed.
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
          {`Best +${(track.maxFavorablePct ?? 0).toFixed(1)}% · Worst −${(track.maxAdversePct ?? 0).toFixed(1)}%`}
        </Text>
        {lead !== null ? (
          <Text style={[text.micro, tabular, { color: leadColor }]}>
            {`${who}: ${formatSigned(lead)} ${basis}${track.hypotheticalFinal ? '' : ' so far'}`}
          </Text>
        ) : null}
      </View>
      {basis === 'est. after costs' && gross !== null ? (
        <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
          {`Before costs ${formatSigned(gross)}. The exit part of the costs is an estimate.`}
        </Text>
      ) : null}
      {entry.scan?.partial ? (
        <Text style={[text.micro, { color: colors.textFaint }]}>
          Some minutes could not be loaded, so a brief touch of a level may be missing.
        </Text>
      ) : null}
    </View>
  )
}

const CallerRow = memo(function CallerRow({
  expectancyR,
  importedCount,
  lateSharePct,
  medianImportRR,
  resolvedCount,
  sourceTag,
  winPct,
}: LensCallerScore) {
  return (
    <GroupCard style={{ gap: 8, marginBottom: 10 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.bodyStrong, { color: colors.text }]}>{sourceTag}</Text>
        <Text style={[text.micro, tabular, { color: colors.textMuted }]}>{`${importedCount} imported`}</Text>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>Already late</Text>
          <Text style={[text.caption, tabular, { color: lateSharePct >= 50 ? colors.riskyFg : colors.safeFg }]}>
            {`${lateSharePct}%`}
          </Text>
        </View>
        <View style={{ gap: 2 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>Median R:R</Text>
          <Text style={[text.caption, tabular, { color: colors.text }]}>
            {medianImportRR !== null ? `${medianImportRR.toFixed(2)}x` : '—'}
          </Text>
        </View>
        <View style={{ gap: 2 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>Exp. R</Text>
          <Text
            style={[
              text.caption,
              tabular,
              {
                color:
                  expectancyR === null || expectancyR === undefined
                    ? colors.textFaint
                    : expectancyR >= 0
                      ? colors.safeFg
                      : colors.dangerFg,
              },
            ]}
          >
            {expectancyR !== null && expectancyR !== undefined
              ? `${expectancyR >= 0 ? '+' : ''}${expectancyR.toFixed(2)}R`
              : `${resolvedCount}/5`}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>Win rate</Text>
          <Text style={[text.caption, tabular, { color: winPct !== null ? colors.text : colors.textFaint }]}>
            {winPct !== null ? `${winPct}%` : `${resolvedCount}/5`}
          </Text>
        </View>
      </View>
    </GroupCard>
  )
})

const JournalEntryCard = memo(function JournalEntryCard({
  entry,
  formatSigned,
}: {
  entry: LensJournalEntry
  formatSigned: (n: number | null) => string | null
}) {
  const decisionBadge =
    entry.decision === 'skipped'
      ? { bg: colors.unknownBg, fg: colors.textMuted, label: 'Skipped' }
      : entry.decision === 'practice'
        ? { bg: colors.cyanTint, fg: colors.cyan, label: 'Practice' }
        : entry.decision === 'limit'
          ? { bg: colors.accentTint, fg: colors.safeFg, label: 'Limit @ Entry' }
          : entry.decision === 'prepared'
            ? { bg: colors.unknownBg, fg: colors.textMuted, label: 'Prepared' }
            : entry.decision === 'submitted'
              ? { bg: colors.riskyBg, fg: colors.riskyFg, label: 'Submitted' }
              : entry.decision === 'cancelled'
                ? { bg: colors.unknownBg, fg: colors.textMuted, label: 'Cancelled' }
                : entry.decision === 'failed'
                  ? { bg: colors.dangerBg, fg: colors.dangerFg, label: 'Failed' }
                  : entry.decision === 'unknown'
                    ? { bg: colors.riskyBg, fg: colors.riskyFg, label: 'Unknown' }
                    : entry.decision === 'legacy'
                      ? { bg: colors.unknownBg, fg: colors.textMuted, label: 'Legacy' }
                      : { bg: colors.safeBg, fg: colors.safeFg, label: 'Confirmed' }

  return (
    <GroupCard style={{ gap: 10, marginBottom: 10 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>
            {`${entry.symbol} · ${entry.draft.side.toUpperCase()}`}
          </Text>
          <Text style={[text.micro, { color: colors.textFaint }]}>
            {`${timeAgo(new Date(entry.createdAt).toISOString())} · Arrival ${formatPerpPrice(entry.arrivalPriceUsd)}`}
          </Text>
        </View>
        <View
          style={{
            backgroundColor: decisionBadge.bg,
            borderRadius: radius.pill,
            paddingHorizontal: 10,
            paddingVertical: 4,
          }}
        >
          <Text style={[text.micro, { color: decisionBadge.fg }]}>{decisionBadge.label}</Text>
        </View>
      </View>

      <View
        style={{
          backgroundColor: colors.surface2,
          borderRadius: radius.chip,
          flexDirection: 'row',
          justifyContent: 'space-between',
          padding: 10,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>Caller plan</Text>
          <Text style={[text.caption, tabular, { color: colors.text }]}>
            {legLabel(entry.callerPlan, formatSigned(entry.callerPlan.pnlUsd))}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>At import</Text>
          <Text style={[text.caption, tabular, { color: colors.text }]}>
            {legLabel(entry.arrivalPlan, formatSigned(entry.arrivalPlan.pnlUsd))}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', flex: 1, gap: 2 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>Import R:R</Text>
          <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
            {entry.arrivalRR !== null ? `${entry.arrivalRR.toFixed(2)}x` : '—'}
          </Text>
        </View>
      </View>

      {entry.reconciledR !== null && entry.reconciledR !== undefined ? (
        <Text
          style={[
            text.micro,
            tabular,
            { color: entry.reconciledR >= 0 ? colors.safeFg : colors.dangerFg, fontFamily: fonts.semibold },
          ]}
        >
          {`Reconciled outcome: ${entry.reconciledR >= 0 ? '+' : ''}${entry.reconciledR.toFixed(2)}R${
            entry.reconciledPnlUsd !== null && entry.reconciledPnlUsd !== undefined
              ? ` (${formatSigned(entry.reconciledPnlUsd) ?? ''})`
              : ''
          }`}
        </Text>
      ) : null}

      <TrackBlock entry={entry} formatSigned={formatSigned} />

      {entry.resolvedAt === null ? (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <WatchTogglePill kind="lens_track" targetId={entry.id} />
        </View>
      ) : null}

      {entry.savedBySkipUsd !== null && entry.savedBySkipUsd > 0 ? (
        <Text style={[text.caption, tabular, { color: colors.safeFg }]}>
          {`Good skip · saved ~${formatSigned(entry.savedBySkipUsd)?.replace(/^\+/, '') ?? ''}`}
        </Text>
      ) : entry.userOutcomeNote ? (
        <Text style={[text.micro, { color: colors.textMuted }]}>{entry.userOutcomeNote}</Text>
      ) : null}
    </GroupCard>
  )
})

export function LensHistoryFeature() {
  const router = useRouter()
  const session = useStore($session)
  const money = useMoney()
  const signedIn = session !== null && !session.user.local && isBackendConfigured

  const journal = useQuery({
    enabled: signedIn,
    queryFn: () => fetchLensJournal(session?.token ?? ''),
    queryKey: ['lens-journal', session?.user.wallet],
    refetchInterval: 30_000,
  })
  const weekly = useQuery({
    enabled: signedIn,
    queryFn: () => api<WeeklyDisciplineReport>('/lens/weekly', { token: session?.token ?? '' }),
    queryKey: ['lens-weekly', session?.user.wallet],
    staleTime: 60_000,
  })

  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.lens))

  const formatSigned = (n: number | null) => {
    if (n === null || !Number.isFinite(n)) return null
    return `${n >= 0 ? '+' : '−'}${money(Math.abs(n))}`
  }

  const rows: RowItem[] = []
  if (journal.data) {
    if (journal.data.callers.length > 0) {
      rows.push({ id: 'sec-callers', kind: 'section', title: 'Callers' })
      for (const c of journal.data.callers) {
        rows.push({ caller: c, id: `caller-${c.sourceTag}`, kind: 'caller' })
      }
    }
    rows.push({ id: 'sec-entries', kind: 'section', title: 'Tracked setups' })
    for (const e of journal.data.entries) {
      rows.push({ entry: e, id: e.id, kind: 'entry' })
    }
  }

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
        <Text style={[text.headline, { color: colors.text }]}>Lens Journal</Text>
        <View style={{ width: 42 }} />
      </View>

      {!signedIn ? (
        <GroupCard style={{ gap: 10, marginTop: 12 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Sign in to view your journal</Text>
          <PrimaryButton label="Sign in" onPress={() => router.push(ROUTES.start)} />
        </GroupCard>
      ) : journal.isPending ? (
        <View style={{ alignItems: 'center', paddingVertical: 32 }}>
          <PulseLoader color={colors.accent} />
        </View>
      ) : (
        <FlashList
          contentContainerStyle={{ paddingBottom: 32 }}
          data={rows}
          getItemType={(item) => item.kind}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <GroupCard style={{ gap: 10, marginTop: 12 }}>
              <Text style={[text.bodyStrong, { color: colors.text }]}>No setups yet</Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                Checked setups and skipped calls appear here with 48h outcome tracking.
              </Text>
              <PrimaryButton label="Open Trade Lens" onPress={() => router.push(ROUTES.lens)} />
            </GroupCard>
          }
          ListHeaderComponent={
            journal.data ? (
              <View style={{ gap: 10, marginBottom: 14 }}>
                <GroupCard style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ gap: 2 }}>
                    <Text style={[text.micro, { color: colors.textMuted }]}>Saved</Text>
                    <Text style={[tabular, { color: colors.safeFg, fontFamily: fonts.bold, fontSize: 22 }]}>
                      {money(journal.data.summary.skippedSavedUsd ?? 0)}
                    </Text>
                  </View>
                  <View style={{ gap: 2 }}>
                    <Text style={[text.micro, { color: colors.textMuted }]}>Checked</Text>
                    <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 22 }]}>
                      {journal.data.summary.totalImported}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <Text style={[text.micro, { color: colors.textMuted }]}>Watching</Text>
                    <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 22 }]}>
                      {journal.data.summary.activeCount}
                    </Text>
                  </View>
                </GroupCard>
                {weekly.data && weekly.data.totalSetups > 0 ? (
                  <GroupCard style={{ gap: 6 }}>
                    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={[text.label, { color: colors.text }]}>7-day discipline report</Text>
                      <Text style={[text.bodyStrong, tabular, { color: colors.accent }]}>
                        {`${weekly.data.disciplineScore}/100`}
                      </Text>
                    </View>
                    <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                      {`${weekly.data.followedCount} traded · ${weekly.data.skippedCount} skipped · ${
                        weekly.data.avgR !== null
                          ? `avg ${weekly.data.avgR >= 0 ? '+' : ''}${weekly.data.avgR.toFixed(2)}R`
                          : 'no settled R yet'
                      }`}
                    </Text>
                  </GroupCard>
                ) : null}
              </View>
            ) : null
          }
          renderItem={({ item }) =>
            item.kind === 'section' ? (
              <Text style={[text.label, { color: colors.textMuted, marginBottom: 8, marginTop: 6 }]}>{item.title}</Text>
            ) : item.kind === 'caller' ? (
              <CallerRow {...item.caller} />
            ) : (
              <JournalEntryCard entry={item.entry} formatSigned={formatSigned} />
            )
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </Screen>
  )
}
