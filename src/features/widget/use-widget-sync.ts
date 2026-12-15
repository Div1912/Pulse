import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { createElement, useEffect } from 'react'
import { Platform } from 'react-native'
import { requestWidgetUpdate } from 'react-native-android-widget'

import { useAlerts } from '@/features/alerts/data-access/use-alerts'
import { $session } from '@/features/auth/session-store'
import { useExits } from '@/features/exits/data-access/use-exits'
import { useFeed } from '@/features/feed/data-access/use-feed'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { exitText } from '@/features/portfolio/ui/portfolio-ui-row'
import { usePredictMe } from '@/features/predict/data-access/use-predict'
import { versusLiveApi } from '@/features/versus/versus-api'
import { useWatch } from '@/features/watch/use-watch'
import { PulseWidget } from '@/features/widget/pulse-widget'
import {
  readWidgetPrefs,
  WIDGET_NAME,
  writeWidgetSnapshot,
  type WidgetMover,
  type WidgetSnapshot,
  type WidgetVersusState,
} from '@/features/widget/widget-snapshot'
import { formatChange, formatMoney, formatUsdPrice } from '@/shared/format'
import { useMoney } from '@/shared/use-money'

/**
 * Keeps the Android home-screen widget synced with real portfolio, Versus pair, Market Matrix,
 * Trade Watch, and Radar alert data. Never fakes live data; records exact sync timestamp.
 */
export function useWidgetSync() {
  const session = useStore($session)
  const wallet = session?.user.wallet ?? null
  const token = session && !session.user.local ? session.token : null
  const portfolio = usePortfolio(wallet)
  const feed = useFeed('top')
  const me = usePredictMe()
  const { query: alerts } = useAlerts()
  const { query: exits } = useExits()
  const { query: watch } = useWatch()
  const versusState = useQuery({
    enabled: Boolean(token) && Platform.OS === 'android',
    queryFn: () => versusLiveApi.state(token!),
    queryKey: ['versus', 'live', 'state', token],
    refetchInterval: 60_000,
    retry: 1,
    staleTime: 30_000,
  })
  const money = useMoney()

  const data = portfolio.data
  const feedCards = feed.data?.cards
  const streak = me.data?.streak ?? 0
  const unread = alerts.data?.unread ?? 0
  const latestAlert = alerts.data?.alerts[0]?.title ?? null
  const exitList = exits.data?.exits
  const topWatch = watch.data?.active[0] ?? null
  const openPair = versusState.data?.openPair ?? null

  useEffect(() => {
    if (Platform.OS !== 'android') return
    if (!data && (!feedCards || feedCards.length === 0)) return

    const move = data?.change24hUsd ?? null
    const movePct = data?.change24hPct ?? null
    const held = data?.holdings.length ?? 0

    const topMover = data
      ? [...data.holdings]
          .filter((h) => h.change24hPct !== null)
          .sort((a, b) => Math.abs(b.change24hPct ?? 0) - Math.abs(a.change24hPct ?? 0))[0]
      : undefined
    const exit = topMover ? (exitList?.find((e) => e.mint === topMover.mint && e.status === 'active') ?? null) : null

    const matrix: WidgetMover[] = (feedCards ?? [])
      .filter((c) => c.priceUsd !== null)
      .slice(0, 4)
      .map((c) => {
        const pct = c.change1hPct ?? 0
        return {
          changePct: pct,
          price: formatUsdPrice(c.priceUsd),
          symbol: c.symbol,
          up: pct >= 0,
        }
      })

    const versus: WidgetVersusState | null = openPair
      ? {
          collateralUsd: openPair.totalCollateralUsd,
          entryRatio: openPair.entryRatio,
          longPnlUsd: openPair.longPnlUsd,
          longSymbol: openPair.longSymbol,
          shortPnlUsd: openPair.shortPnlUsd,
          shortSymbol: openPair.shortSymbol,
          totalPnlPct: openPair.totalPnlPct,
          totalPnlUsd: openPair.totalPnlUsd,
          up: openPair.totalPnlUsd >= 0,
        }
      : null

    const snapshot: WidgetSnapshot = {
      alerts: unread,
      at: data ? Date.parse(data.updatedAt) || Date.now() : Date.now(),
      detail:
        move === null
          ? null
          : `${move >= 0 ? '+' : '−'}${formatMoney(Math.abs(move), 'USD', null)} across ${held} ${held === 1 ? 'asset' : 'assets'}`,
      holdingsCount: held,
      latestAlert,
      matrix,
      mover: topMover
        ? `${topMover.symbol} ${formatChange(topMover.change24hPct)}${exit ? ` · ${exitText(exit)}` : ''}`
        : null,
      netWorth: data ? money(data.totalValueUsd) : null,
      streak,
      today: move === null ? null : `${move >= 0 ? '+' : '−'}${money(Math.abs(move))}`,
      todayPct: movePct === null ? null : formatChange(movePct),
      up: move === null || move === 0 ? null : move > 0,
      versus,
      watch: topWatch
        ? {
            detail: topWatch.snapshot.body,
            headline: topWatch.snapshot.title,
            status: topWatch.status,
          }
        : null,
    }

    writeWidgetSnapshot(snapshot)
    const prefs = readWidgetPrefs()
    void requestWidgetUpdate({
      renderWidget: (info) => createElement(PulseWidget, { height: info.height, prefs, snapshot, width: info.width }),
      widgetName: WIDGET_NAME,
    }).catch(() => undefined)
  }, [data, exitList, feedCards, latestAlert, money, openPair, streak, topWatch, unread])
}
