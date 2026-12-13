import type { PredictLeaderboard } from '@/shared/api/types'

/**
 * Sample board for looking at the screen before the server route exists. Used only when the app is started with
 * EXPO_PUBLIC_UI_PREVIEW=1; a normal or release build never reads it. The screen labels it "Preview data".
 */
export function previewLeaderboard(now = Date.now()): PredictLeaderboard {
  const names = ['orca.skr', null, 'moss.skr', null, 'zap.skr', null, 'kite.skr', null, 'lumen.skr', null]
  const entries = names.map((label, i) => ({
    accuracyPct: i % 3 === 2 ? null : 72 - i * 3,
    calls: 48 - i * 4,
    label,
    points: 480 - i * 40,
    rank: i + 1,
    wallet: `PrevW${String(i + 1).padStart(2, '0')}xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`,
  }))
  return {
    entries,
    me: {
      accuracyPct: 58,
      calls: 17,
      label: null,
      points: 90,
      rank: 12,
      wallet: 'PrevMe00xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    },
    players: 41,
    weekEnd: now + 3 * 86_400_000,
    weekStart: now - 4 * 86_400_000,
  }
}
