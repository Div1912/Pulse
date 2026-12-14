import type { Href } from 'expo-router'

import { api } from '@/shared/api/client'
import type { WatchDurationMin, WatchResponse, WatchSession, WatchTarget, WatchTargetKind } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'

export const fetchWatch = (token: string) => api<WatchResponse>('/watch', { token })

export const startWatch = (
  token: string,
  body: { durationMin: WatchDurationMin; kind: WatchTargetKind; targetId: string },
) => api<{ session: WatchSession }>('/watch/start', { body, method: 'POST', token })

export const stopWatch = (token: string, id: string) =>
  api<{ ok: boolean }>('/watch/stop', { body: { id }, method: 'POST', token })

export function watchRouteFor(target: WatchTarget): {
  mint?: string
  route: Href
  routeString: string
  screen: string
} {
  if (target.kind === 'perp') {
    const r = `/perps/${encodeURIComponent(target.symbol)}`
    return { route: ROUTES.perp(target.symbol), routeString: r, screen: 'perp' }
  }
  if (target.kind === 'practice_perp') {
    return { route: ROUTES.perps, routeString: '/perps', screen: 'perps' }
  }
  if (target.kind === 'lens_track') {
    return { route: ROUTES.lensHistory, routeString: '/lens/history', screen: 'lens_history' }
  }
  if (target.kind === 'practice_spot') {
    return { mint: target.mint ?? undefined, route: ROUTES.portfolio, routeString: '/portfolio', screen: 'portfolio' }
  }
  if (target.mint) {
    return {
      mint: target.mint,
      route: ROUTES.token(target.mint),
      routeString: `/token/${target.mint}`,
      screen: 'token',
    }
  }
  return { route: ROUTES.watch, routeString: '/watch', screen: 'watch' }
}
