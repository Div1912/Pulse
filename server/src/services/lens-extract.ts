import { env } from '../env'
import type { EntrySpec, SetupDraft, SetupSide } from '../rules/lens'
import { extractSourceTag, parseSignalText } from '../rules/lens-parse'

const MAX_IMAGE_BYTES = 4 * 1024 * 1024
const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])

export class LensExtractError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface ExtractInput {
  text?: string
  imageBase64?: string
  mimeType?: string
}

export interface ExtractOutput {
  draft: SetupDraft
  method: 'deterministic' | 'vision'
  warnings: string[]
}

const EXTRACTION_PROMPT = `Extract the cryptocurrency trading setup from the provided message or chart screenshot (including TradingView green/red Long or Short Position risk-reward boxes).
Return STRICT JSON matching this exact schema:
{
  "symbolOrMint": string | null,
  "side": "long" | "short",
  "entryLow": number | null,
  "entryHigh": number | null,
  "isMarketEntry": boolean,
  "targets": number[],
  "stopLoss": number | null,
  "callerLeverage": number | null,
  "sourceTag": string | null
}
Hard rules:
- NEVER invent, guess, or calculate missing prices. If stop-loss, entry, or target is not visible, return null (or [] for targets).
- For a single entry price, set both entryLow and entryHigh to that exact number.
- Ignore R:R multipliers like "2.0x" when reading callerLeverage; callerLeverage is only explicit leverage like "10x" or "20x".`

function positiveNum(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[$,\s]/g, '')) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

function sanitizeModelDraft(raw: unknown, fallbackText?: string): { draft: SetupDraft; warnings: string[] } {
  if (typeof raw !== 'object' || raw === null) {
    throw new LensExtractError(422, 'Could not read a valid trading setup from this screenshot.')
  }
  const obj = raw as Record<string, unknown>
  const sym = typeof obj.symbolOrMint === 'string' ? obj.symbolOrMint.trim().replace(/^\$/, '') : ''
  if (!sym) {
    throw new LensExtractError(422, 'Could not identify the token or market in this screenshot.')
  }
  const symbolOrMint = sym.length >= 32 ? sym : sym.toUpperCase()
  const side: SetupSide = obj.side === 'short' ? 'short' : 'long'

  const eLow = positiveNum(obj.entryLow)
  const eHigh = positiveNum(obj.entryHigh)
  let entry: EntrySpec = null
  if (eLow !== null && eHigh !== null) {
    entry = Math.abs(eLow - eHigh) < 1e-12 ? eLow : [Math.min(eLow, eHigh), Math.max(eLow, eHigh)]
  } else if (eLow !== null || eHigh !== null) {
    entry = eLow ?? eHigh
  }

  const rawTargets = Array.isArray(obj.targets) ? obj.targets : []
  const targets = [...new Set(rawTargets.map(positiveNum).filter((n): n is number => n !== null))].sort((a, b) =>
    side === 'long' ? a - b : b - a,
  )
  const stopLoss = positiveNum(obj.stopLoss)
  const lev = positiveNum(obj.callerLeverage)
  const callerLeverage = lev !== null && lev >= 1 && lev <= 125 ? Math.round(lev) : null
  const modelSource =
    typeof obj.sourceTag === 'string' && obj.sourceTag.trim() ? obj.sourceTag.trim().slice(0, 32) : null
  const sourceTag = modelSource ?? (fallbackText ? extractSourceTag(fallbackText) : null)

  const warnings: string[] = []
  if (stopLoss === null) warnings.push('Stop-loss was not visible; add one before trading.')
  if (targets.length === 0) warnings.push('Target price was not visible; add one to check reward-to-risk.')
  if (entry === null && obj.isMarketEntry !== true)
    warnings.push('Entry level was not visible; using live market price.')

  const present =
    (entry !== null || obj.isMarketEntry === true ? 1 : 0) + (targets.length > 0 ? 1 : 0) + (stopLoss !== null ? 1 : 0)

  return {
    draft: {
      activeTargetIndex: 0,
      callerLeverage,
      entry,
      parseConfidence: present === 3 ? 'high' : present === 2 ? 'medium' : 'low',
      ...(fallbackText ? { rawText: fallbackText } : {}),
      side,
      signalTimestampMs: null,
      sourceTag,
      stopLoss,
      symbolOrMint,
      targets,
    },
    warnings,
  }
}

/**
 * Tier-1 deterministic parser first; Tier-2 Gemini Flash REST fallback only for screenshots or low-confidence prose.
 */
export async function extractSetup(input: ExtractInput): Promise<ExtractOutput> {
  const text = input.text?.trim() ?? ''
  const rawImage = input.imageBase64?.replace(/^data:image\/[a-zA-Z+]+;base64,/, '').trim() ?? ''

  if (!text && !rawImage) {
    throw new LensExtractError(400, 'Paste a trading setup message or attach a screenshot.')
  }

  if (text && !rawImage) {
    const parsed = parseSignalText(text)
    if (parsed.draft && (parsed.draft.parseConfidence === 'high' || !env.geminiKey)) {
      return { draft: parsed.draft, method: 'deterministic', warnings: parsed.warnings }
    }
    if (!env.geminiKey) {
      throw new LensExtractError(422, parsed.warnings[0] ?? 'Could not parse a trading setup from that text.')
    }
  }

  let mimeType = (input.mimeType ?? 'image/jpeg').toLowerCase()
  if (mimeType === 'image/jpg') mimeType = 'image/jpeg'
  if (rawImage) {
    if (!ALLOWED_MIME.has(mimeType)) {
      throw new LensExtractError(400, 'Unsupported image format. Use PNG, JPEG, or WebP.')
    }
    const approxBytes = Math.floor((rawImage.length * 3) / 4)
    if (approxBytes > MAX_IMAGE_BYTES) {
      throw new LensExtractError(413, 'Screenshot is larger than 4 MB. Crop it and try again.')
    }
  }

  if (!env.geminiKey) {
    throw new LensExtractError(
      503,
      'Screenshot reading is not enabled on this server yet — paste the signal text or enter levels manually.',
    )
  }

  const parts: Record<string, unknown>[] = [{ text: EXTRACTION_PROMPT }]
  if (text) parts.push({ text: `Signal text:\n${text.slice(0, 4000)}` })
  if (rawImage) parts.push({ inlineData: { data: rawImage, mimeType } })

  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    {
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 },
      }),
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': env.geminiKey,
      },
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
    },
  ).catch(() => null)

  if (!response || !response.ok) {
    if (text) {
      const fallback = parseSignalText(text)
      if (fallback.draft) return { draft: fallback.draft, method: 'deterministic', warnings: fallback.warnings }
    }
    throw new LensExtractError(502, 'Could not read the screenshot right now. Paste the levels or try again.')
  }

  const payload = (await response.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  } | null
  const jsonText = payload?.candidates?.[0]?.content?.parts?.[0]?.text
  if (!jsonText) {
    throw new LensExtractError(422, 'No trading setup was detected in that image.')
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(jsonText)
  } catch {
    throw new LensExtractError(422, 'Could not read structured levels from that screenshot.')
  }

  const { draft, warnings } = sanitizeModelDraft(parsedJson, text || undefined)
  return { draft, method: 'vision', warnings }
}
