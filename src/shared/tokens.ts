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
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 18 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  button: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20 },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  headline: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21 },
  heroSerif: { fontFamily: fonts.serif, fontSize: 42, lineHeight: 46 },
  label: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 16 },
  micro: { fontFamily: fonts.medium, fontSize: 10, lineHeight: 13 },
  title: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 25 },
  titleXl: { fontFamily: fonts.bold, fontSize: 27, lineHeight: 33 },
} as const

export const tabular = { fontVariant: ['tabular-nums'] as ['tabular-nums'] }

/** Floating bottom nav: 64 bar + 12 gap, excluding the system inset. */
export const TAB_BAR_HEIGHT = 76
