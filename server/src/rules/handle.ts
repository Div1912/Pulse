/**
 * Pulse usernames, like a UPI id: `zack@pulse` stands for a wallet address. Lowercase letters, digits, `.` and `_`,
 * 3 to 20 characters, starting and ending with a letter or digit. Names that could pass as Pulse or a partner are
 * reserved, so nobody can pose as them.
 */
export const HANDLE_SUFFIX = '@pulse'
const SHAPE = /^[a-z0-9](?:[a-z0-9._]{1,18})[a-z0-9]$/
const RESERVED = new Set([
  'admin',
  'coingecko',
  'help',
  'jup',
  'jupiter',
  'official',
  'pay',
  'phantom',
  'pulse',
  'root',
  'security',
  'seeker',
  'solana',
  'solanamobile',
  'solflare',
  'superteam',
  'support',
  'system',
  'team',
  'wallet',
])

/** "Zack@Pulse ", "zack @pulse", "pulse:zack" → "zack". Returns the bare name without checking it. */
export const normalizeHandle = (input: string) =>
  input
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .toLowerCase()
    .replace(/^pulse:/, '')
    .replace(/^@/, '')
    .replace(/\s*@\s*pulse\.?$/, '')
    .trim()

export type HandleProblem = 'short' | 'long' | 'chars' | 'reserved'

/** Why a name can't be used, or null when its shape is fine. Taken names are checked by the store. */
export function handleProblem(name: string): HandleProblem | null {
  if (name.length < 3) return 'short'
  if (name.length > 20) return 'long'
  if (!SHAPE.test(name) || /[._]{2}/.test(name)) return 'chars'
  if (RESERVED.has(name.replace(/[._]/g, ''))) return 'reserved'
  return null
}

export const handleProblemText: Record<HandleProblem | 'taken', string> = {
  chars: 'Use letters, numbers, . or _ and start and end with a letter or number.',
  long: 'Use 20 characters or fewer.',
  reserved: 'That name is reserved.',
  short: 'Use at least 3 characters.',
  taken: 'That name is taken.',
}

/** How long a name you leave stays yours, so nobody can take it and receive payments meant for you. */
export const HANDLE_HOLD_MS = 30 * 24 * 60 * 60 * 1000
