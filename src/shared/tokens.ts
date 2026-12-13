// Design tokens — values from docs/design/DESIGN_SYSTEM.md. Screens use these only, never raw hex.

export const colors = {
  accent: '#61EE81',
  accentInk: '#0C1A10',
  accentTint: '#15281D',
  bg: '#131314',
  dangerBg: '#65272D',
  dangerFg: '#FFB3B9',
  down: '#F75F6E',
  hairline: 'rgba(255,255,255,0.06)',
  riskyBg: '#4C461C',
  riskyFg: '#F2C14E',
  safeBg: '#254920',
  safeFg: '#B7F99B',
  seeker: '#C8F169',
  surface: '#1C1C1E',
  surface2: '#262629',
  surface3: '#2E2E32',
  text: '#F4F3EF',
  textFaint: '#5F6163',
  textMuted: '#9E9D99',
  unknownBg: '#2E2E32',
  unknownFg: '#9E9D99',
  up: '#87DB7F',
} as const

export const fonts = {
  medium: 'Inter_500Medium',
  regular: 'Inter_400Regular',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  serif: 'InstrumentSerif_400Regular',
} as const

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 } as const
export const SCREEN_MARGIN = 20

export const radius = { button: 16, card: 18, chip: 12, group: 24, pill: 999 } as const

export const text = {
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 20 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22 },
  button: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 22 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 17 },
  headline: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24 },
  heroSerif: { fontFamily: fonts.serif, fontSize: 48, lineHeight: 52 },
  label: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18 },
  micro: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
  title: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28 },
  titleXl: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 38 },
} as const

export const tabular = { fontVariant: ['tabular-nums'] as ['tabular-nums'] }

/** Floating bottom nav: 64 bar + 12 gap, excluding the system inset. */
export const TAB_BAR_HEIGHT = 76
