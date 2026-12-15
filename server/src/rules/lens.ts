import { latePct, lateTone, type LateTone } from './late'
import {
  liquidationPrice,
  MAX_MARGIN_USD,
  MIN_MARGIN_USD,
  MODES,
  modeCap,
  type PerpMode,
  type PerpSide,
  stopBeforeLiquidation,
} from './perps'

export type SetupSide = PerpSide
export type VenueKind = 'perp' | 'spot'
export type EntrySpec = number | [number, number] | null
export type ParseConfidence = 'high' | 'medium' | 'low'
/** [unixSeconds, open, high, low, close, volume] */
export type LensCandle = [number, number, number, number, number, number]

export interface SetupDraft {
  rawText?: string
  symbolOrMint: string
  side: SetupSide
  /** Single entry price, [low, high] zone, or null when caller wrote CMP / omitted entry. */
  entry: EntrySpec
  targets: number[]
  activeTargetIndex: number
  stopLoss: number | null
  callerLeverage: number | null
  signalTimestampMs: number | null
  sourceTag: string | null
  parseConfidence: ParseConfidence
}

export type LifecycleStatus = 'waiting_for_entry' | 'valid_entry' | 'late_drifted' | 'already_played_out' | 'incomplete'

export interface SetupMath {
  entryBand: [number, number] | null
  entryRef: number | null
  activeTarget: number | null
  validGeometry: boolean
  geometryError: string | null
  originalRR: number | null
  currentRR: number | null
  /** Positive = moved away from entry toward target; negative = below long entry / above short entry. */
  driftPct: number | null
  driftTone: LateTone | null
}

export interface LifecycleCheck {
  status: LifecycleStatus
  headline: string
  reason: string
  playedOutHit: 'tp' | 'sl' | null
  playedOutAtMs: number | null
  canLimitAtOriginalEntry: boolean
}

const ENTRY_BAND_TOLERANCE = 0.015
const CANDLE_TOUCH_TOLERANCE = 0.002
const DEFAULT_LOOKBACK_MS = 4 * 3_600_000
const LIQ_BUFFER_PCT = 0.005
const SPOT_MAX_NOTIONAL_USD = 1_000

export function normalizeEntryBand(entry: EntrySpec): [number, number] | null {
  if (typeof entry === 'number') return Number.isFinite(entry) && entry > 0 ? [entry, entry] : null
  if (Array.isArray(entry)) {
    const [a, b] = entry
    if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return null
    return a <= b ? [a, b] : [b, a]
  }
  return null
}

export function activeTargetOf(draft: Pick<SetupDraft, 'targets' | 'activeTargetIndex'>): number | null {
  if (draft.targets.length === 0) return null
  const idx = Math.min(Math.max(0, draft.activeTargetIndex), draft.targets.length - 1)
  const t = draft.targets[idx]
  return typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : null
}

/** Pure R:R, entry drift, and level geometry check against live `nowPrice`. */
export function evaluateSetupMath(draft: SetupDraft, nowPrice: number): SetupMath {
  const entryBand = normalizeEntryBand(draft.entry)
  const entryRef = entryBand ? (entryBand[0] + entryBand[1]) / 2 : null
  const activeTarget = activeTargetOf(draft)
  const sl = draft.stopLoss !== null && Number.isFinite(draft.stopLoss) && draft.stopLoss > 0 ? draft.stopLoss : null

  const invalid = (geometryError: string): SetupMath => ({
    activeTarget,
    currentRR: null,
    driftPct: null,
    driftTone: null,
    entryBand,
    entryRef,
    geometryError,
    originalRR: null,
    validGeometry: false,
  })

  if (!Number.isFinite(nowPrice) || nowPrice <= 0) return invalid('Live market price is unavailable.')
  if (sl === null) return invalid('Caller did not provide a stop-loss.')
  if (activeTarget === null) return invalid('Caller did not provide a take-profit target.')

  const baseEntry = entryRef ?? nowPrice
  const long = draft.side === 'long'
  if (long && sl >= baseEntry) return invalid('For a long setup, stop-loss must be below entry.')
  if (long && activeTarget <= baseEntry) return invalid('For a long setup, target must be above entry.')
  if (!long && sl <= baseEntry) return invalid('For a short setup, stop-loss must be above entry.')
  if (!long && activeTarget >= baseEntry) return invalid('For a short setup, target must be below entry.')

  const originalRR =
    entryRef !== null && Math.abs(entryRef - sl) > 0
      ? Math.abs(activeTarget - entryRef) / Math.abs(entryRef - sl)
      : null

  const currReward = long ? activeTarget - nowPrice : nowPrice - activeTarget
  const currRisk = long ? nowPrice - sl : sl - nowPrice
  const currentRR = currRisk <= 0 ? null : currReward <= 0 ? 0 : currReward / currRisk

  const rawLate = entryRef !== null ? latePct(nowPrice, entryRef) : null
  const driftPct = rawLate === null ? null : long ? rawLate : -rawLate
  const driftTone = driftPct === null ? null : lateTone(driftPct)

  return {
    activeTarget,
    currentRR,
    driftPct,
    driftTone,
    entryBand,
    entryRef,
    geometryError: null,
    originalRR,
    validGeometry: true,
  }
}

/**
 * Checks whether the setup is still waiting, inside entry, drifted late, or already hit TP/SL in recent candles.
 */
export function classifyLifecycle(
  draft: SetupDraft,
  nowPrice: number,
  candles: LensCandle[],
  nowMs: number,
  precomputed?: SetupMath,
): LifecycleCheck {
  const math = precomputed ?? evaluateSetupMath(draft, nowPrice)
  if (!math.validGeometry || math.activeTarget === null || draft.stopLoss === null) {
    return {
      canLimitAtOriginalEntry: false,
      headline: 'Incomplete setup',
      playedOutAtMs: null,
      playedOutHit: null,
      reason: math.geometryError ?? 'Setup levels are incomplete.',
      status: 'incomplete',
    }
  }

  const long = draft.side === 'long'
  const tp = math.activeTarget
  const sl = draft.stopLoss

  // Immediate check against live price first.
  if (long ? nowPrice >= tp : nowPrice <= tp) {
    return {
      canLimitAtOriginalEntry: false,
      headline: 'Target already reached',
      playedOutAtMs: nowMs,
      playedOutHit: 'tp',
      reason: 'Current market price has already reached the target level.',
      status: 'already_played_out',
    }
  }
  if (long ? nowPrice <= sl : nowPrice >= sl) {
    return {
      canLimitAtOriginalEntry: false,
      headline: 'Stop-loss already crossed',
      playedOutAtMs: nowMs,
      playedOutHit: 'sl',
      reason: 'Current market price has already crossed the stop-loss level.',
      status: 'already_played_out',
    }
  }

  if (math.entryBand !== null) {
    const [bandLow, bandHigh] = math.entryBand
    const fromMs = draft.signalTimestampMs ?? nowMs - DEFAULT_LOOKBACK_MS
    const ordered = [...candles]
      .filter(([ts]) => ts * 1000 >= fromMs - 60_000 && ts * 1000 <= nowMs + 60_000)
      .sort((a, b) => a[0] - b[0])

    let entryTouched = false
    for (const [ts, , high, low] of ordered) {
      if (entryTouched) {
        const hitTp = long ? high >= tp : low <= tp
        const hitSl = long ? low <= sl : high >= sl
        if (hitTp || hitSl) {
          const hit = hitSl && !hitTp ? 'sl' : 'tp'
          return {
            canLimitAtOriginalEntry: false,
            headline: hit === 'tp' ? 'Setup already played out' : 'Stop already triggered',
            playedOutAtMs: ts * 1000,
            playedOutHit: hit,
            reason:
              hit === 'tp'
                ? 'Entry triggered earlier and recent candles already hit the target before retracing.'
                : 'Entry triggered earlier and recent candles already crossed the stop-loss.',
            status: 'already_played_out',
          }
        }
      }
      if (low <= bandHigh * (1 + CANDLE_TOUCH_TOLERANCE) && high >= bandLow * (1 - CANDLE_TOUCH_TOLERANCE)) {
        entryTouched = true
      }
    }

    const inBand = nowPrice >= bandLow * (1 - ENTRY_BAND_TOLERANCE) && nowPrice <= bandHigh * (1 + ENTRY_BAND_TOLERANCE)
    if (inBand) {
      return {
        canLimitAtOriginalEntry: false,
        headline: 'In entry range',
        playedOutAtMs: null,
        playedOutHit: null,
        reason: 'Current market price is inside the original entry range with reward-to-risk intact.',
        status: 'valid_entry',
      }
    }

    const movedTowardTp = long
      ? nowPrice > bandHigh * (1 + ENTRY_BAND_TOLERANCE)
      : nowPrice < bandLow * (1 - ENTRY_BAND_TOLERANCE)
    if (movedTowardTp) {
      return {
        canLimitAtOriginalEntry: true,
        headline: 'Entry has moved',
        playedOutAtMs: null,
        playedOutHit: null,
        reason: 'Price has moved toward the target. Entering at market now degrades the original reward-to-risk.',
        status: 'late_drifted',
      }
    }

    return {
      canLimitAtOriginalEntry: true,
      headline: 'Waiting for entry',
      playedOutAtMs: null,
      playedOutHit: null,
      reason: 'Price has not reached the stated entry level yet.',
      status: 'waiting_for_entry',
    }
  }

  return {
    canLimitAtOriginalEntry: false,
    headline: 'Market-entry setup',
    playedOutAtMs: null,
    playedOutHit: null,
    reason: 'Caller specified current market entry; risk-reward is measured from live price.',
    status: 'valid_entry',
  }
}

/** Whether immediate market entry is permitted for a lifecycle state (`waiting_for_entry` must not market-buy). */
export function canTradeNow(status: LifecycleStatus): boolean {
  return status === 'valid_entry' || status === 'late_drifted'
}

export interface RiskSizeInput {
  side: SetupSide
  venue: VenueKind
  riskBudgetUsd: number
  entryUsed: number
  stopLoss: number | null
  target: number | null
  /** Perp taker fee (Phoenix). Spot passes quote-derived rates in `entryCostRate` / `exitCostRate` instead. */
  takerFeeRate?: number
  /** Cost of entering, as a share of notional. Defaults to `takerFeeRate`. */
  entryCostRate?: number
  /** Cost of exiting, as a share of notional. Defaults to `takerFeeRate`. */
  exitCostRate?: number
  mode?: PerpMode
  callerLeverage?: number | null
  venueMaxLeverage?: number
  maintenancePct?: number
  remainingDailyLossUsd?: number | null
  maxNotionalCapUsd?: number
  /** Available wallet balance in USD to clamp spot position size so sizing never exceeds funds. */
  walletBalanceUsd?: number | null
}

export interface RiskSizePlan {
  ok: boolean
  reason: string | null
  effectiveRiskUsd: number
  cappedByDailyLimit: boolean
  notionalUsd: number | null
  quantity: number | null
  marginUsd: number | null
  safeLeverage: number | null
  liquidationUsd: number | null
  leverageWarning: string | null
  expectedLossAtSlUsd: number | null
  expectedGainAtTpUsd: number | null
  /** Cost of entering this position, in USD (included in the loss at SL and deducted from the gain at TP). */
  entryCostUsd: number | null
  /** Cost of exiting this position, in USD (same treatment). */
  exitCostUsd: number | null
  /** Reward : risk after both costs (gain at TP over loss at SL); the screen's gross R:R is before costs. */
  netRR: number | null
}

const emptyPlan = (reason: string, effectiveRiskUsd = 0, cappedByDailyLimit = false): RiskSizePlan => ({
  cappedByDailyLimit,
  effectiveRiskUsd,
  entryCostUsd: null,
  exitCostUsd: null,
  expectedGainAtTpUsd: null,
  expectedLossAtSlUsd: null,
  leverageWarning: null,
  liquidationUsd: null,
  marginUsd: null,
  netRR: null,
  notionalUsd: null,
  ok: false,
  quantity: null,
  reason,
  safeLeverage: null,
})

/** Gain at TP over loss at SL, both after fees. Null when either side is missing or zero. */
function netRewardRisk(gain: number | null, loss: number): number | null {
  if (gain === null || !(gain > 0) || !(loss > 0)) return null
  return gain / loss
}

/**
 * Risk-first position sizing: sizes notional so hitting `stopLoss` (including entry and exit costs) loses at most
 * `riskBudgetUsd`, while capping leverage so isolated liquidation never fires before `stopLoss`.
 */
export function sizeForRisk(input: RiskSizeInput): RiskSizePlan {
  if (!Number.isFinite(input.riskBudgetUsd) || input.riskBudgetUsd <= 0) {
    return emptyPlan('Choose a risk budget above $0.')
  }
  if (!Number.isFinite(input.entryUsed) || input.entryUsed <= 0) {
    return emptyPlan('Entry price must be above $0.')
  }
  if (input.stopLoss === null || !Number.isFinite(input.stopLoss) || input.stopLoss <= 0) {
    return emptyPlan('Add a stop-loss to calculate safe position size.')
  }

  const long = input.side === 'long'
  if (long ? input.stopLoss >= input.entryUsed : input.stopLoss <= input.entryUsed) {
    return emptyPlan(`Stop-loss must be ${long ? 'below' : 'above'} the entry price.`)
  }

  if (
    input.remainingDailyLossUsd !== undefined &&
    input.remainingDailyLossUsd !== null &&
    input.remainingDailyLossUsd <= 0
  ) {
    return emptyPlan('Daily loss limit reached. Buys resume at midnight IST.', 0, true)
  }

  const cappedByDailyLimit =
    input.remainingDailyLossUsd !== undefined &&
    input.remainingDailyLossUsd !== null &&
    input.remainingDailyLossUsd < input.riskBudgetUsd
  const effectiveRiskUsd = cappedByDailyLimit ? (input.remainingDailyLossUsd as number) : input.riskBudgetUsd

  const entryRate = Math.max(0, input.entryCostRate ?? input.takerFeeRate ?? 0)
  const exitRate = Math.max(0, input.exitCostRate ?? input.takerFeeRate ?? 0)
  const stopPct = Math.abs(input.entryUsed - input.stopLoss) / input.entryUsed
  const unitLoss = stopPct + entryRate + exitRate
  const rawNotional = effectiveRiskUsd / unitLoss

  const gainFor = (notional: number) => {
    if (input.target === null || !Number.isFinite(input.target) || input.target <= 0) return null
    const rewardPct = (long ? input.target - input.entryUsed : input.entryUsed - input.target) / input.entryUsed
    if (rewardPct <= 0) return 0
    return Math.max(0, (rewardPct - entryRate - exitRate) * notional)
  }

  if (input.venue === 'spot') {
    if (!long) return emptyPlan('Short setups require a listed Perp market.')
    if (
      input.walletBalanceUsd !== undefined &&
      input.walletBalanceUsd !== null &&
      (!Number.isFinite(input.walletBalanceUsd) || input.walletBalanceUsd <= 0)
    ) {
      return emptyPlan('Wallet balance is too low to size this spot setup.', effectiveRiskUsd, cappedByDailyLimit)
    }
    const balanceCap =
      input.walletBalanceUsd !== undefined && input.walletBalanceUsd !== null
        ? input.walletBalanceUsd
        : Number.POSITIVE_INFINITY
    const cap = Math.min(input.maxNotionalCapUsd ?? SPOT_MAX_NOTIONAL_USD, balanceCap)
    const notionalUsd = Math.min(rawNotional, cap)
    const cappedByBalance = rawNotional > balanceCap
    return {
      cappedByDailyLimit,
      effectiveRiskUsd,
      entryCostUsd: notionalUsd * entryRate,
      exitCostUsd: notionalUsd * exitRate,
      expectedGainAtTpUsd: gainFor(notionalUsd),
      expectedLossAtSlUsd: notionalUsd * unitLoss,
      leverageWarning: cappedByBalance
        ? `Position capped to available wallet balance ($${notionalUsd.toFixed(2)}).`
        : input.callerLeverage && input.callerLeverage > 1
          ? 'Spot execution uses 1x (no liquidation risk).'
          : null,
      liquidationUsd: null,
      marginUsd: notionalUsd,
      netRR: netRewardRisk(gainFor(notionalUsd), notionalUsd * unitLoss),
      notionalUsd,
      ok: true,
      quantity: notionalUsd / input.entryUsed,
      reason: null,
      safeLeverage: 1,
    }
  }

  const mode = input.mode ?? 'protect'
  const venueMax = Math.max(1, Math.floor(input.venueMaxLeverage ?? 20))
  const maintPct = input.maintenancePct ?? 50
  const capLev = Math.max(1, Math.floor(modeCap(mode, venueMax)))

  let maxSafeLev = 0
  for (let lev = capLev; lev >= 1; lev--) {
    const liq = liquidationPrice(input.side, input.entryUsed, lev, maintPct)
    const bufferOk = Math.abs(input.stopLoss - liq) / input.entryUsed >= LIQ_BUFFER_PCT
    if (stopBeforeLiquidation(input.side, input.stopLoss, liq) && bufferOk) {
      maxSafeLev = lev
      break
    }
  }

  if (maxSafeLev < 1) {
    return emptyPlan('Stop-loss is too wide for isolated perp maintenance margin; use Spot instead.', effectiveRiskUsd)
  }

  let leverageWarning: string | null = null
  let chosenLev: number
  const callerLev =
    input.callerLeverage !== undefined && input.callerLeverage !== null && input.callerLeverage >= 1
      ? Math.floor(input.callerLeverage)
      : null

  if (callerLev !== null) {
    if (callerLev <= maxSafeLev) {
      chosenLev = callerLev
    } else {
      chosenLev = maxSafeLev
      leverageWarning =
        callerLev > capLev
          ? `${MODES[mode].label} mode caps leverage at ${capLev}x (caller suggested ${callerLev}x); using ${maxSafeLev}x.`
          : `Caller's ${callerLev}x would liquidate before the $${input.stopLoss} stop-loss; capped to safe ${maxSafeLev}x.`
    }
  } else {
    chosenLev = Math.min(maxSafeLev, mode === 'protect' ? 3 : 5)
  }

  // Keep margin inside Phoenix bounds without exceeding safe leverage or risk budget.
  const maxNotional = Math.min(input.maxNotionalCapUsd ?? MAX_MARGIN_USD * maxSafeLev, MAX_MARGIN_USD * maxSafeLev)
  const notionalUsd = Math.min(rawNotional, maxNotional)

  while (chosenLev > 1 && notionalUsd / chosenLev < MIN_MARGIN_USD) {
    chosenLev--
  }
  while (chosenLev < maxSafeLev && notionalUsd / chosenLev > MAX_MARGIN_USD) {
    chosenLev++
  }

  const marginUsd = notionalUsd / chosenLev
  if (marginUsd < MIN_MARGIN_USD) {
    return emptyPlan(
      `This stop width sizes to $${marginUsd.toFixed(2)} margin, below Phoenix’s $${MIN_MARGIN_USD} minimum. Increase risk budget or use Practice.`,
      effectiveRiskUsd,
      cappedByDailyLimit,
    )
  }

  const liquidationUsd = liquidationPrice(input.side, input.entryUsed, chosenLev, maintPct)

  return {
    cappedByDailyLimit,
    effectiveRiskUsd,
    entryCostUsd: notionalUsd * entryRate,
    exitCostUsd: notionalUsd * exitRate,
    expectedGainAtTpUsd: gainFor(notionalUsd),
    expectedLossAtSlUsd: notionalUsd * unitLoss,
    leverageWarning,
    liquidationUsd,
    marginUsd,
    netRR: netRewardRisk(gainFor(notionalUsd), notionalUsd * unitLoss),
    notionalUsd,
    ok: true,
    quantity: notionalUsd / input.entryUsed,
    reason: null,
    safeLeverage: chosenLev,
  }
}
