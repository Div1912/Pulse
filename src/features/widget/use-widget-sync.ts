import { useStore } from '@nanostores/react'
import { createElement, useEffect } from 'react'
import { Platform } from 'react-native'
import { requestWidgetUpdate } from 'react-native-android-widget'

import { useAlerts } from '@/features/alerts/data-access/use-alerts'
import { $session } from '@/features/auth/session-store'
import { useExits } from '@/features/exits/data-access/use-exits'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { exitText } from '@/features/portfolio/ui/portfolio-ui-row'
import { usePredictMe } from '@/features/predict/data-access/use-predict'
import { useWatch } from '@/features/watch/use-watch'
import { PulseWidget } from '@/features/widget/pulse-widget'
import { WIDGET_NAME, writeWidgetSnapshot, type WidgetSnapshot } from '@/features/widget/widget-snapshot'
import { formatChange, formatMoney } from '@/shared/format'
import { useMoney } from '@/shared/use-money'

/** Keeps the home-screen widget in step with the app: today's profit, biggest mover, and active Trade Watch fallback. */
export function useWidgetSync() {
  const session = useStore($session)
  const wallet = session?.user.wallet ?? null
  const portfolio = usePortfolio(wallet)
  const me = usePredictMe()
  const { query: alerts } = useAlerts()
  const { query: exits } = useExits()
  const { query: watch } = useWatch()
  const money = useMoney()

  const data = portfolio.data
  const streak = me.data?.streak ?? 0
  const unread = alerts.data?.unread ?? 0
  const exitList = exits.data?.exits
  const topWatch = watch.data?.active[0] ?? null

  useEffect(() => {
    if (Platform.OS !== 'android' || !data) return
    const move = data.change24hUsd
    const held = data.holdings.length
    const mover = [...data.holdings]
      .filter((h) => h.change24hPct !== null)
      .sort((a, b) => Math.abs(b.change24hPct ?? 0) - Math.abs(a.change24hPct ?? 0))[0]
    const exit = mover ? (exitList?.find((e) => e.mint === mover.mint && e.status === 'active') ?? null) : null
    const snapshot: WidgetSnapshot = {
      alerts: unread,
      at: Date.parse(data.updatedAt) || Date.now(),
      detail:
        move === null
          ? null
          : `${move >= 0 ? '+' : '−'}${formatMoney(Math.abs(move), 'USD', null)} across ${held} ${held === 1 ? 'token' : 'tokens'}`,
      mover: mover ? `${mover.symbol} ${formatChange(mover.change24hPct)}${exit ? ` · ${exitText(exit)}` : ''}` : null,
      streak,
      today: move === null ? null : `${move >= 0 ? '+' : '−'}${money(Math.abs(move))}`,
      up: move === null || move === 0 ? null : move > 0,
      watch: topWatch
        ? {
            detail: topWatch.snapshot.body,
            headline: topWatch.snapshot.title,
            status: topWatch.status,
          }
        : null,
    }
    writeWidgetSnapshot(snapshot)
    void requestWidgetUpdate({
      renderWidget: () => createElement(PulseWidget, { snapshot }),
      widgetName: WIDGET_NAME,
    }).catch(() => undefined)
  }, [data, exitList, money, streak, topWatch, unread])
}
