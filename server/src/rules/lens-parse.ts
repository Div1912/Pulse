import type { EntrySpec, ParseConfidence, SetupDraft, SetupSide } from './lens'

export interface ParseResult {
  draft: SetupDraft | null
  warnings: string[]
}

const STOP_WORDS = new Set([
  'BUY',
  'SELL',
  'LONG',
  'SHORT',
  'ENTRY',
  'EP',
  'CMP',
  'MARKET',
  'TARGET',
  'TARGETS',
  'TP',
  'TP1',
  'TP2',
  'TP3',
  'TP4',
  'SL',
  'STOP',
  'STOPLOSS',
  'LOSS',
  'INVALIDATION',
  'LEV',
  'LEVERAGE',
  'CROSS',
  'ISOLATED',
  'SPOT',
  'PERP',
  'PERPS',
  'USD',
  'USDT',
  'USDC',
  'RR',
  'RISK',
  'REWARD',
  'SIGNAL',
  'SETUP',
  'CALL',
  'OPEN',
  'WITH',
  'PULSE',
])

const MINT_RE = /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/
const NUM_PART = '\\$?\\s*([0-9]{1,3}(?:,[0-9]{3})+(?:\\.[0-9]+)?|[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)'

function parseNum(raw: string | undefined): number | null {
  if (!raw) return null
  const cleaned = raw.replace(/[$,\s]/g, '')
  const n = Number(cleaned)
  return Number.isFinite(n) && n > 0 ? n : null
}

function extractNumbers(segment: string): number[] {
  const matches = segment.matchAll(new RegExp(NUM_PART, 'g'))
  const out: number[] = []
  for (const m of matches) {
    const n = parseNum(m[1])
    if (n !== null) out.push(n)
  }
  return out
}

export function extractSourceTag(text: string): string | null {
  const xMatch = text.match(/(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,25})(?:\/|\b)/i)
  if (xMatch?.[1] && !['i', 'home', 'search', 'intent', 'status'].includes(xMatch[1].toLowerCase())) {
    return `@${xMatch[1]}`
  }
  const tgMatch = text.match(/(?:https?:\/\/)?t\.me\/(?:s\/)?([A-Za-z0-9_]{3,32})(?:\/|\b)/i)
  if (tgMatch?.[1] && tgMatch[1].toLowerCase() !== 'joinchat') {
    return `t.me/${tgMatch[1]}`
  }
  const fwd = text.match(/forwarded from\s+([^\n\r|]{2,32})/i)
  if (fwd?.[1]) return fwd[1].trim()
  const handle =
    text.match(/(?:by|from|via|caller:?)\s+(@[A-Za-z0-9_]{2,25})/i) ?? text.match(/(?:^|\s)(@[A-Za-z0-9_]{2,25})\b/)
  return handle?.[1] ?? null
}

/** L3: Extracts relative ("posted 20 min ago", "2h ago") or ISO signal timestamps from text; null if absent. */
export function extractSignalTimestamp(text: string, nowMs = Date.now()): number | null {
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)\b/)
  if (iso?.[1]) {
    const parsed = Date.parse(iso[1].includes('T') || iso[1].endsWith('Z') ? iso[1] : `${iso[1].replace(' ', 'T')}Z`)
    if (Number.isFinite(parsed) && parsed <= nowMs + 5 * 60_000) return parsed
  }
  const rel = text.match(
    /\b(?:posted|sent|called|shared)?\s*(\d{1,3})\s*(min(?:ute)?s?|m|hrs?|hours?|h|days?|d)\s+ago\b/i,
  )
  if (rel?.[1] && rel[2]) {
    const qty = Number(rel[1])
    const unit = rel[2].toLowerCase()
    if (Number.isFinite(qty) && qty >= 0) {
      const mult = unit.startsWith('d') ? 86_400_000 : unit.startsWith('h') ? 3_600_000 : 60_000
      return nowMs - qty * mult
    }
  }
  if (/\bjust now\b/i.test(text)) return nowMs
  return null
}

function extractSymbolOrMint(text: string): string | null {
  // Strip URLs before scanning for Base58 mints or tickers.
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ')
  const mint = withoutUrls.match(MINT_RE)?.[1]
  if (mint) return mint

  const pair = withoutUrls.match(/\b([A-Za-z]{2,12})\s*(?:\/|-)\s*(?:USDT|USDC|USD|PERP)\b/i)?.[1]
  if (pair && !STOP_WORDS.has(pair.toUpperCase())) return pair.toUpperCase()

  const cashtag = withoutUrls.match(/(?:^|\s)\$([A-Za-z][A-Za-z0-9]{1,11})\b/)?.[1]
  if (cashtag && !STOP_WORDS.has(cashtag.toUpperCase())) return cashtag.toUpperCase()

  const nearSide =
    withoutUrls.match(/\b([A-Za-z]{2,10})\s+(?:LONG|SHORT|PERP)\b/i)?.[1] ??
    withoutUrls.match(/\b(?:LONG|SHORT|BUY|SELL)\s+\$?([A-Za-z]{2,10})\b/i)?.[1]
  if (nearSide && !STOP_WORDS.has(nearSide.toUpperCase())) return nearSide.toUpperCase()

  for (const token of withoutUrls.matchAll(/\b([A-Z]{2,10})\b/g)) {
    const sym = token[1]!
    if (!STOP_WORDS.has(sym)) return sym
  }
  return null
}

function extractLeverage(lines: string[]): number | null {
  for (const line of lines) {
    if (/\b(?:r:r|rr|reward|risk)\b/i.test(line)) continue
    const explicit =
      line.match(/\b(?:lev|leverage)\s*[:=-]?\s*(\d{1,3})\s*x\b/i)?.[1] ??
      line.match(/\b(\d{1,3})\s*x\s*(?:lev|leverage|isolated|cross|long|short)\b/i)?.[1] ??
      line.match(/\b(?:long|short)\s+(\d{1,3})\s*x\b/i)?.[1]
    if (explicit) {
      const n = Number(explicit)
      if (n >= 1 && n <= 125) return n
    }
  }
  return null
}

/**
 * Deterministic 0-ms parser for structured Telegram / WhatsApp / X trading setups and `pulse://lens` URLs.
 */
export function parseSignalText(rawInput: string, nowMs = Date.now()): ParseResult {
  const warnings: string[] = []
  const trimmed = rawInput.trim()
  if (!trimmed) return { draft: null, warnings: ['Empty input.'] }

  // Direct `pulse://lens?...` query parameters support.
  if (/^(?:pulse:\/\/lens|https?:\/\/[^\s/]+\/lens)\?/i.test(trimmed)) {
    try {
      const qIndex = trimmed.indexOf('?')
      const params = new URLSearchParams(trimmed.slice(qIndex + 1))
      const sym = params.get('symbol') ?? params.get('mint')
      if (sym) {
        const side: SetupSide = params.get('side')?.toLowerCase() === 'short' ? 'short' : 'long'
        const eLow = parseNum(params.get('entryLow') ?? params.get('entry') ?? undefined)
        const eHigh = parseNum(params.get('entryHigh') ?? undefined)
        const entry: EntrySpec = eLow !== null && eHigh !== null && eLow !== eHigh ? [eLow, eHigh] : eLow
        const targets = (params.get('tp') ?? '')
          .split(',')
          .map((s) => parseNum(s))
          .filter((n): n is number => n !== null)
        const sl = parseNum(params.get('sl') ?? undefined)
        const lev = parseNum(params.get('lev') ?? undefined)
        const ts = Number(params.get('ts') ?? '')
        return {
          draft: {
            activeTargetIndex: 0,
            callerLeverage: lev !== null ? Math.round(lev) : null,
            entry,
            parseConfidence: sym && targets.length > 0 && sl !== null ? 'high' : 'medium',
            rawText: trimmed,
            side,
            signalTimestampMs: Number.isFinite(ts) && ts > 1_600_000_000_000 ? ts : null,
            sourceTag: params.get('src'),
            stopLoss: sl,
            symbolOrMint: sym,
            targets,
          },
          warnings,
        }
      }
    } catch {
      // Fall through to standard text parser.
    }
  }

  const lines = trimmed
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter(Boolean)

  const symbolOrMint = extractSymbolOrMint(trimmed)
  if (!symbolOrMint) return { draft: null, warnings: ['Could not identify a token ticker or Solana mint address.'] }

  const hasShortWord = /\b(?:short|shorting|sell|bearish)\b/i.test(trimmed)
  const hasLongWord = /\b(?:long|longing|buy|bullish)\b/i.test(trimmed)

  let entry: EntrySpec = null
  let isCmpEntry = false
  const targetsRaw: number[] = []
  let stopLoss: number | null = null

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const nextLine = lines[i + 1]

    // Entry line (supports single line "Entry: $100", range "Entry: 98 - 101", or two-line label + value)
    if (
      entry === null &&
      !isCmpEntry &&
      /^(?:[-•*🟢🔵🎯]\s*)?(?:entry(?:\s*(?:price|zone|range))?|ep|buy\s*(?:zone|at|range)?)\b/i.test(line)
    ) {
      const afterLabel = line.replace(
        /^(?:[-•*🟢🔵🎯]\s*)?(?:entry(?:\s*(?:price|zone|range))?|ep|buy\s*(?:zone|at|range)?)\s*[:=-]?\s*/i,
        '',
      )
      const source = afterLabel || (nextLine && /^\$?[0-9.]/.test(nextLine) ? nextLine : '')
      if (/\b(?:cmp|market|now|current)\b/i.test(source)) {
        isCmpEntry = true
      } else {
        const rangeMatch = source.match(new RegExp(`${NUM_PART}\\s*(?:-|–|—|to|~)\\s*${NUM_PART}`, 'i'))
        if (rangeMatch) {
          const a = parseNum(rangeMatch[1])
          const b = parseNum(rangeMatch[2])
          if (a !== null && b !== null) entry = a === b ? a : [Math.min(a, b), Math.max(a, b)]
        } else {
          const nums = extractNumbers(source)
          if (nums[0] !== undefined) entry = nums[0]
        }
      }
      continue
    }

    // Stop-loss line
    if (stopLoss === null && /^(?:[-•*🛑❌🔴]\s*)?(?:stop\s*-?\s*loss|sl|stop|invalidation)\b/i.test(line)) {
      const afterLabel = line.replace(/^(?:[-•*🛑❌🔴]\s*)?(?:stop\s*-?\s*loss|sl|stop|invalidation)\s*[:=-]?\s*/i, '')
      const source = afterLabel || (nextLine && /^\$?[0-9.]/.test(nextLine) ? nextLine : '')
      const nums = extractNumbers(source)
      if (nums[0] !== undefined) stopLoss = nums[0]
      continue
    }

    // Targets line ("TP1: 105", "Targets: 105 / 110 / 120", "Target\n$110")
    if (/^(?:[-•*🎯✅🟢]\s*)?(?:targets?|take\s*-?\s*profits?|tp\s*[1-9]?)\b/i.test(line)) {
      const afterLabel = line.replace(
        /^(?:[-•*🎯✅🟢]\s*)?(?:targets?|take\s*-?\s*profits?|tp\s*[1-9]?)\s*[:=-]?\s*/i,
        '',
      )
      const source = afterLabel || (nextLine && /^\$?[0-9.]/.test(nextLine) ? nextLine : '')
      for (const n of extractNumbers(source)) targetsRaw.push(n)
    }
  }

  // Inline single-line fallback (e.g. "SOL LONG Entry 100 TP 110 SL 95")
  if (entry === null && !isCmpEntry) {
    const inlineRange = trimmed.match(
      new RegExp(`\\b(?:entry|ep)\\s*[:=-]?\\s*${NUM_PART}\\s*(?:-|–|—|to)\\s*${NUM_PART}`, 'i'),
    )
    if (inlineRange) {
      const a = parseNum(inlineRange[1])
      const b = parseNum(inlineRange[2])
      if (a !== null && b !== null) entry = a === b ? a : [Math.min(a, b), Math.max(a, b)]
    } else if (/\b(?:entry|ep)\s*[:=-]?\s*(?:cmp|market)\b/i.test(trimmed)) {
      isCmpEntry = true
    } else {
      const inlineEntry = trimmed.match(new RegExp(`\\b(?:entry|ep)\\s*[:=-]?\\s*${NUM_PART}`, 'i'))
      const n = parseNum(inlineEntry?.[1])
      if (n !== null) entry = n
    }
  }

  if (stopLoss === null) {
    const inlineSl = trimmed.match(
      new RegExp(`\\b(?:stop\\s*-?\\s*loss|sl|invalidation)\\s*[:=-]?\\s*${NUM_PART}`, 'i'),
    )
    const n = parseNum(inlineSl?.[1])
    if (n !== null) stopLoss = n
  }

  if (targetsRaw.length === 0) {
    for (const m of trimmed.matchAll(
      new RegExp(
        `\\b(?:targets?|take\\s*-?\\s*profit|tp[1-9]?)\\s*[:=-]?\\s*(${NUM_PART}(?:\\s*[/,|]\\s*${NUM_PART})*)`,
        'gi',
      ),
    )) {
      for (const n of extractNumbers(m[1] ?? '')) targetsRaw.push(n)
    }
  }

  const entryMid = typeof entry === 'number' ? entry : Array.isArray(entry) ? (entry[0] + entry[1]) / 2 : null
  let side: SetupSide = hasShortWord && !hasLongWord ? 'short' : 'long'
  if (!hasShortWord && !hasLongWord && entryMid !== null && targetsRaw[0] !== undefined && stopLoss !== null) {
    if (targetsRaw[0] < entryMid && stopLoss > entryMid) side = 'short'
  }

  const dedupedTargets = [...new Set(targetsRaw)].sort((a, b) => (side === 'long' ? a - b : b - a))
  if (stopLoss === null) warnings.push('Stop-loss was not found in the signal.')
  if (dedupedTargets.length === 0) warnings.push('Take-profit target was not found in the signal.')
  if (entry === null && !isCmpEntry) warnings.push('Entry price was not found; evaluating from current market price.')

  const foundCount =
    (entry !== null || isCmpEntry ? 1 : 0) + (dedupedTargets.length > 0 ? 1 : 0) + (stopLoss !== null ? 1 : 0)
  const parseConfidence: ParseConfidence = foundCount === 3 ? 'high' : foundCount === 2 ? 'medium' : 'low'

  return {
    draft: {
      activeTargetIndex: 0,
      callerLeverage: extractLeverage(lines),
      entry,
      parseConfidence,
      rawText: trimmed,
      side,
      signalTimestampMs: extractSignalTimestamp(trimmed, nowMs),
      sourceTag: extractSourceTag(trimmed),
      stopLoss,
      symbolOrMint,
      targets: dedupedTargets,
    },
    warnings,
  }
}
