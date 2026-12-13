// Design tokens — proper deep black obsidian surfaces + Pulse lime accent.

export const colors = {
  accent: '#61EE81',
  accentInk: '#07150C',
  accentTint: 'rgba(97,238,129,0.14)',
  bg: '#08090B',
  blue: '#A1A1AA',
  blueTint: 'rgba(255,255,255,0.06)',
  cyan: '#D4D4D8',
  cyanTint: 'rgba(255,255,255,0.06)',
  dangerBg: 'rgba(248,98,116,0.16)',
  dangerFg: '#FF9EA9',
  down: '#F86274',
  downTint: 'rgba(248,98,116,0.14)',
  hairline: 'rgba(255,255,255,0.07)',
  riskyBg: 'rgba(242,193,78,0.16)',
  riskyFg: '#F5CA63',
  safeBg: 'rgba(97,238,129,0.14)',
  safeFg: '#9BF7AE',
  seeker: '#C8F169',
  surface: '#111214',
  surface2: '#16171A',
  surface3: '#1E1F24',
  text: '#F5F5F7',
  textFaint: '#6B6D75',
  textMuted: '#9CA0AA',
  unknownBg: 'rgba(255,255,255,0.07)',
  unknownFg: '#9CA0AA',
  up: '#5CE887',
  upTint: 'rgba(92,232,135,0.14)',
  violet: '#E4E4E7',
  violetTint: 'rgba(255,255,255,0.06)',
} as const

/** Neutral + lime allocation palette. */
export const ALLOCATION_COLORS = ['#61EE81', '#E4E4E7', '#A1A1AA', '#52525B'] as const

export const fonts = {
  bold: 'Inter_700Bold',
  medium: 'Inter_500Medium',
  regular: 'Inter_400Regular',
  semibold: 'Inter_600SemiBold',
  serif: 'InstrumentSerif_400Regular',
} as const

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 } as const
export const SCREEN_MARGIN = 20

export const radius = { button: 18, card: 20, chip: 14, group: 24, pill: 999 } as const

export const text = {
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  button: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20 },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  headline: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21 },
  heroSerif: { fontFamily: fonts.serif, fontSize: 42, lineHeight: 46 },
  label: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 16 },
  micro: { fontFamily: fonts.medium, fontSize: 10.5, lineHeight: 14 },
  title: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26 },
  titleXl: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34 },
} as const

export const tabular = { fontVariant: ['tabular-nums'] as ['tabular-nums'] }

/** Floating bottom nav: 64 bar + 12 gap, excluding the system inset. */
export const TAB_BAR_HEIGHT = 76
