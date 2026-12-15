import { randomBytes, randomUUID } from 'node:crypto'
import { Hono } from 'hono'

import type {
  LensApproveResponse,
  LensDecision,
  LensDraftView,
  LensEntryWatch,
  LensEvaluateResponse,
  LensJournalEntry,
  LensJournalResponse,
  LensParseResponse,
  LensShareDetailResponse,
  LensShareSnapshot,
  LensVenue,
} from '../api-types'
import { fail, upstreamDown } from '../http'
import {
  activeTargetOf,
  classifyLifecycle,
  evaluateSetupMath,
  type LensCandle,
  type SetupDraft,
  type RiskSizePlan,
  sizeForRisk,
} from '../rules/lens'
import { buildPlanV2, compareApprovalSnapshot, computePositionPlan, runPlanCheck } from '../rules/lens-check'
import { buildWeeklyDisciplineReport, enrichJournalOutcome } from '../rules/lens-journal'
import { estimateFundingHoldCost } from '../rules/perp-risk'
import { baseSymbol } from '../rules/logos'
import { realizedToday } from '../rules/loss-limit'
import { pickMainPool } from '../rules/main-pool'
import { CATEGORIES } from '../rules/majors'
import { liquidationPrice, planOrder } from '../rules/perps'
import { applyBuy } from '../rules/practice'
import { perpLogos, poolOhlcv, searchPools, tokenInfo, tokenPools } from '../services/coingecko/rest'
import type { SpotCostRates } from '../rules/lens-costs'
import { quoteSpotCosts } from '../services/lens-costs'
import { extractSetup, LensExtractError } from '../services/lens-extract'
import {
  addEntryWatch,
  addJournalEntry,
  buildCallerScorecards,
  deleteEntryWatch,
  findShareSnapshot,
  isWeeklyReportOptedOut,
  journalOf,
  listEntryWatches,
  saveShareSnapshot,
  setWeeklyReportOptOut,
  updateJournalEntry,
} from '../services/lens-store'
import { perpCandles, perpMarkets, type PerpMarket } from '../services/phoenix'
import { bookOf, saveBook } from '../services/practice-store'
import { smartTokensNow } from '../services/smart-money'
import { assess, num } from '../services/token-safety'
import { tradesOf } from '../services/trade-store'
import { findUser } from '../services/user-store'
import { walletFromRequest } from './auth'

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const perpBase = (sym: string) => baseSymbol(sym.replace(/[-/](?:perp|usd|usdc|usdt)$/i, ''))

const KNOWN_SYMBOL_TO_MINT: Record<string, string> = {
  BTC: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh',
  ETH: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs',
  SKR: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3',
  SOL: 'So11111111111111111111111111111111111111112',
  WBTC: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh',
  WETH: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs',
}
for (const cat of Object.values(CATEGORIES)) {
  for (const [mint, sym] of cat.tokens) {
    KNOWN_SYMBOL_TO_MINT[sym.toUpperCase()] = mint
  }
}

function parseDraftBody(raw: unknown): SetupDraft | null {
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Record<string, unknown>
  const sym = typeof o.symbolOrMint === 'string' ? o.symbolOrMint.trim().replace(/^\$/, '') : ''
  if (!sym || sym.length > 64) return null
  const side = o.side === 'short' ? 'short' : o.side === 'long' ? 'long' : null
  if (!side) return null

  const pos = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
  let entry: SetupDraft['entry'] = null
  if (typeof o.entry === 'number') {
    entry = pos(o.entry)
  } else if (Array.isArray(o.entry) && o.entry.length === 2) {
    const a = pos(o.entry[0])
    const b = pos(o.entry[1])
    if (a !== null && b !== null) entry = [Math.min(a, b), Math.max(a, b)]
  }

  const targets = Array.isArray(o.targets)
    ? o.targets
        .map(pos)
        .filter((n): n is number => n !== null)
        .slice(0, 6)
    : []
  const activeTargetIndex =
    typeof o.activeTargetIndex === 'number' && Number.isInteger(o.activeTargetIndex) && o.activeTargetIndex >= 0
      ? o.activeTargetIndex
      : 0
  const stopLoss = pos(o.stopLoss)
  const lev = pos(o.callerLeverage)
  const ts = pos(o.signalTimestampMs)
  const sourceTag = typeof o.sourceTag === 'string' && o.sourceTag.trim() ? o.sourceTag.trim().slice(0, 36) : null
  const conf = o.parseConfidence === 'high' || o.parseConfidence === 'medium' ? o.parseConfidence : 'low'

  return {
    activeTargetIndex,
    callerLeverage: lev !== null && lev <= 125 ? Math.round(lev) : null,
    entry,
    parseConfidence: conf,
    ...(typeof o.rawText === 'string' ? { rawText: o.rawText.slice(0, 4000) } : {}),
    side,
    signalTimestampMs: ts,
    sourceTag,
    stopLoss,
    symbolOrMint: MINT_RE.test(sym) ? sym : sym.toUpperCase(),
    targets,
  }
}

interface ResolvedAsset {
  symbol: string
  name: string
  mint: string | null
  imageUrl: string | null
  perp: PerpMarket | null
  spot: {
    priceUsd: number
    poolAddress: string
    liquidityUsd: number | null
    safetyLabel: LensEvaluateResponse['onChain']['safetyLabel']
    safetyReason: string | null
    updatedAt: string
  } | null
}

async function resolveAsset(symbolOrMint: string): Promise<ResolvedAsset | null> {
  const isMint = MINT_RE.test(symbolOrMint)
  const upper = symbolOrMint.toUpperCase()
  const baseWanted = perpBase(symbolOrMint)

  const markets = await perpMarkets().catch(() => [] as PerpMarket[])
  let matchedPerp: PerpMarket | null = null
  if (!isMint) {
    matchedPerp = markets.find((m) => m.symbol.toUpperCase() === upper || perpBase(m.symbol) === baseWanted) ?? null
  }

  let candidateMint: string | null = isMint ? symbolOrMint : (KNOWN_SYMBOL_TO_MINT[upper] ?? null)
  let searchedImage: string | null = null
  let searchedName: string | null = null
  let searchedSymbol: string | null = null

  if (!candidateMint && !matchedPerp) {
    const search = await searchPools(symbolOrMint).catch(() => null)
    if (search) {
      const tokenMap = new Map(
        (search.value.included ?? []).filter((t) => t.type === 'token').map((t) => [t.id, t.attributes]),
      )
      const matching = search.value.data
        .map((p) => ({ pool: p.attributes, token: tokenMap.get(p.relationships.base_token.data.id) }))
        .filter((x) => x.token && x.token.symbol.toUpperCase() === upper)
        .sort((a, b) => (num(b.pool.reserve_in_usd) ?? 0) - (num(a.pool.reserve_in_usd) ?? 0))[0]
      const best =
        matching ??
        search.value.data
          .map((p) => ({ pool: p.attributes, token: tokenMap.get(p.relationships.base_token.data.id) }))
          .filter((x) => Boolean(x.token))
          .sort((a, b) => (num(b.pool.reserve_in_usd) ?? 0) - (num(a.pool.reserve_in_usd) ?? 0))[0]
      if (best?.token) {
        candidateMint = best.token.address
        searchedImage = best.token.image_url
        searchedName = best.token.name
        searchedSymbol = best.token.symbol
      }
    }
  }

  let spot: ResolvedAsset['spot'] = null
  let spotSymbol: string | null = searchedSymbol
  let spotName: string | null = searchedName
  let spotImage: string | null = searchedImage

  if (candidateMint) {
    const pools = await tokenPools(candidateMint).catch(() => null)
    const main = pools ? pickMainPool(pools.value.data, candidateMint) : null
    if (main && pools) {
      const price = num(main.attributes.base_token_price_usd)
      if (price !== null && price > 0) {
        const info = await tokenInfo(candidateMint).catch(() => null)
        const { input, result } = assess({ info, mint: candidateMint, pool: main.attributes, poolFetchedAt: pools.at })
        const attrs = info?.value.data.attributes
        spotSymbol = attrs?.symbol ?? spotSymbol ?? main.attributes.name.split('/')[0]?.trim() ?? upper
        spotName = attrs?.name ?? spotName ?? main.attributes.name
        spotImage = attrs?.image_url ?? spotImage ?? null
        spot = {
          liquidityUsd: input.liquidityUsd,
          poolAddress: main.attributes.address,
          priceUsd: price,
          safetyLabel: result.label,
          safetyReason: result.reason,
          updatedAt: new Date(pools.at).toISOString(),
        }

        if (!matchedPerp && spotSymbol) {
          const symLower = perpBase(spotSymbol)
          matchedPerp = markets.find((m) => perpBase(m.symbol) === symLower) ?? null
        }
      }
    }
  }

  if (!matchedPerp && !spot) return null

  let imageUrl = spotImage
  if (!imageUrl && matchedPerp) {
    const logos = await perpLogos([matchedPerp.symbol]).catch(() => ({}) as Record<string, string | null>)
    imageUrl = logos[matchedPerp.symbol] ?? null
  }

  const symbol = (spotSymbol ?? (matchedPerp ? perpBase(matchedPerp.symbol).toUpperCase() : upper)).toUpperCase()
  const name = spotName ?? matchedPerp?.name ?? symbol

  return {
    imageUrl,
    mint: spot ? candidateMint : null,
    name,
    perp: matchedPerp && matchedPerp.markPrice > 0 ? matchedPerp : null,
    spot,
    symbol,
  }
}

async function runEvaluation(
  draft: SetupDraft,
  riskBudgetUsd: number,
  venuePref: 'auto' | LensVenue,
  wallet: string | null,
  mode: 'protect' | 'smart' | 'pro' = 'protect',
): Promise<
  { ok: true; value: LensEvaluateResponse } | { ok: false; status: 404 | 422; code: string; message: string }
> {
  const resolved = await resolveAsset(draft.symbolOrMint)
  if (!resolved) {
    return {
      code: 'asset_not_found',
      message: `No Solana pool or Phoenix perp market was found for "${draft.symbolOrMint}".`,
      ok: false,
      status: 404,
    }
  }

  const availableVenues: LensVenue[] = []
  if (resolved.perp) availableVenues.push('perp')
  if (resolved.spot) availableVenues.push('spot')

  let activeVenue: LensVenue
  if (venuePref !== 'auto' && availableVenues.includes(venuePref)) {
    activeVenue = venuePref
  } else if (draft.side === 'short' || (draft.callerLeverage ?? 0) > 1) {
    activeVenue = resolved.perp ? 'perp' : 'spot'
  } else if (resolved.perp && draft.stopLoss !== null && draft.targets.length > 0) {
    activeVenue = 'perp'
  } else {
    activeVenue = availableVenues[0]!
  }

  const priceUsd =
    activeVenue === 'perp' && resolved.perp
      ? resolved.perp.markPrice
      : (resolved.spot?.priceUsd ?? resolved.perp!.markPrice)
  const updatedAt =
    activeVenue === 'perp' && resolved.perp
      ? new Date().toISOString()
      : (resolved.spot?.updatedAt ?? new Date().toISOString())

  let candles: LensCandle[] = []
  if (activeVenue === 'perp' && resolved.perp) {
    candles = await perpCandles(resolved.perp.symbol, '4h').catch(() => [])
  } else if (resolved.spot) {
    const ohlcv = await poolOhlcv(resolved.spot.poolAddress, 'minute', 5, 48).catch(() => null)
    candles = ohlcv?.value.data.attributes.ohlcv_list ?? []
  }

  const nowMs = Date.now()
  const math = evaluateSetupMath(draft, priceUsd)
  const lifecycle = classifyLifecycle(draft, priceUsd, candles, nowMs, math)

  let remainingDailyLossUsd: number | null = null
  if (wallet) {
    const user = findUser(wallet)
    if (user?.lossLimitUsd && user.lossLimitUsd > 0) {
      const netToday = realizedToday(tradesOf(wallet), nowMs)
      const lostToday = Math.max(0, -netToday)
      remainingDailyLossUsd = Math.max(0, user.lossLimitUsd - lostToday)
    }
  }

  const perpFeeRate = activeVenue === 'perp' && resolved.perp ? resolved.perp.takerFee : null
  const sizeAt = (entryUsed: number, entryCostRate: number, exitCostRate: number): RiskSizePlan =>
    sizeForRisk({
      callerLeverage: draft.callerLeverage,
      entryCostRate,
      entryUsed,
      exitCostRate,
      maintenancePct: resolved.perp?.maintenancePct ?? 50,
      mode,
      remainingDailyLossUsd,
      riskBudgetUsd,
      side: draft.side,
      stopLoss: draft.stopLoss,
      target: math.activeTarget,
      venue: activeVenue,
      venueMaxLeverage: resolved.perp?.maxLeverage ?? 1,
    })

  // Spot costs come from real Jupiter quotes. They depend on the size and the size depends on them, so size once
  // without costs, price that size, then size again with the quoted rates (the second size is slightly smaller, so the
  // quoted rates are, if anything, a little pessimistic). Perps use Phoenix's published taker fee.
  let spotRates: SpotCostRates | null = null
  if (activeVenue === 'spot' && resolved.mint) {
    const provisional = sizeAt(priceUsd, 0, 0)
    if (provisional.ok && provisional.notionalUsd !== null) {
      spotRates = await quoteSpotCosts(resolved.mint, priceUsd, provisional.notionalUsd)
    }
  }
  const entryRate = perpFeeRate ?? spotRates?.entryRate ?? 0
  const exitRate = perpFeeRate ?? spotRates?.exitRate ?? 0
  const costsKnown = perpFeeRate !== null || spotRates !== null
  const costSource =
    perpFeeRate !== null ? ('phoenix_fee' as const) : spotRates !== null ? ('jupiter_quote' as const) : null
  const costsNote =
    perpFeeRate !== null
      ? 'Phoenix taker fees only; price slippage is not included.'
      : spotRates === null
        ? 'Jupiter quote unavailable, so fees and price impact are not included.'
        : null

  /** A plan from `sizeAt`, tagged with where its costs came from. Without known costs the cost fields stay empty. */
  const withCostMeta = (plan: RiskSizePlan, entryKind: 'known' | 'estimated') => ({
    ...plan,
    costSource,
    costsNote,
    entryCostKind: plan.ok && costsKnown ? entryKind : null,
    ...(costsKnown ? {} : { entryCostUsd: null, exitCostUsd: null, netRR: null }),
  })

  const marketSizing = withCostMeta(sizeAt(priceUsd, entryRate, exitRate), 'known')
  const limitSizing =
    math.entryRef !== null && lifecycle.canLimitAtOriginalEntry
      ? withCostMeta(sizeAt(math.entryRef, entryRate, exitRate), 'estimated')
      : null

  const liqUsd = resolved.spot?.liquidityUsd ?? null
  const estNotional = marketSizing.notionalUsd
  // The sell quote already includes price impact; use it when there is one. The liquidity-based figure is only the
  // fallback, and it is shown, never added to the costs above.
  const estimatedExitSlippagePct =
    spotRates !== null
      ? Number((spotRates.exitRate * 100).toFixed(2))
      : activeVenue === 'spot' && liqUsd !== null && liqUsd > 0 && estNotional !== null && estNotional > 0
        ? Number(((estNotional / (liqUsd / 2 + estNotional)) * 100).toFixed(2))
        : null

  const smartRow = resolved.mint ? (smartTokensNow().find((t) => t.mint === resolved.mint) ?? null) : null
  const smartHolders = smartRow?.smartHolders ?? null
  const smartMoneyNote =
    smartHolders !== null && smartHolders > 0
      ? `${smartHolders} ranked smart ${smartHolders === 1 ? 'wallet holds' : 'wallets hold'} ${resolved.symbol}`
      : null

  const fundingEstimate =
    activeVenue === 'perp' && resolved.perp && marketSizing.notionalUsd
      ? estimateFundingHoldCost({
          fundingIntervalHours: resolved.perp.fundingIntervalHours,
          fundingPerInterval: resolved.perp.fundingPerInterval,
          notionalUsd: marketSizing.notionalUsd,
          side: draft.side,
        })
      : null

  const baseValue = {
    asset: {
      activeVenue,
      availableVenues,
      imageUrl: resolved.imageUrl,
      mint: resolved.mint,
      name: resolved.name,
      perpSymbol: resolved.perp?.symbol ?? null,
      priceUsd,
      symbol: resolved.symbol,
      updatedAt,
    },
    draft,
    fundingEstimate,
    lifecycle,
    limitSizing,
    marketSizing,
    math,
    onChain: {
      estimatedExitSlippagePct,
      liquidityUsd: liqUsd,
      safetyLabel: resolved.spot?.safetyLabel ?? null,
      safetyReason: resolved.spot?.safetyReason ?? null,
      smartHolders,
      smartMoneyNote,
    },
  }

  return {
    ok: true,
    value: {
      ...baseValue,
      plan: buildPlanV2(baseValue, riskBudgetUsd, nowMs),
      planCheck: runPlanCheck({ ev: baseValue, fundingEstimate, nowMs }),
    },
  }
}

export const lens = new Hono()

lens.post('/lens/parse', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    imageBase64?: unknown
    mimeType?: unknown
    text?: unknown
  } | null
  if (!body) return fail(c, 400, 'bad_json', 'Send a signal message or screenshot.')

  try {
    const out = await extractSetup({
      imageBase64: typeof body.imageBase64 === 'string' ? body.imageBase64 : undefined,
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : undefined,
      text: typeof body.text === 'string' ? body.text : undefined,
    })
    return c.json(out satisfies LensParseResponse)
  } catch (error) {
    if (error instanceof LensExtractError) {
      return fail(c, error.status as 400 | 413 | 422 | 502 | 503, 'parse_failed', error.message)
    }
    console.error('lens parse failed', error)
    return upstreamDown(c)
  }
})

lens.post('/lens/evaluate', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    draft?: unknown
    mode?: unknown
    riskBudgetUsd?: unknown
    venue?: unknown
  } | null
  const draft = parseDraftBody(body?.draft)
  if (!draft) return fail(c, 400, 'bad_draft', 'Provide a valid trading setup to evaluate.')

  const riskBudgetUsd =
    typeof body?.riskBudgetUsd === 'number' && Number.isFinite(body.riskBudgetUsd) && body.riskBudgetUsd > 0
      ? Math.min(body.riskBudgetUsd, 1_000)
      : 10
  const venuePref: 'auto' | LensVenue = body?.venue === 'perp' || body?.venue === 'spot' ? body.venue : 'auto'
  const mode = body?.mode === 'smart' || body?.mode === 'pro' ? body.mode : 'protect'
  const wallet = await walletFromRequest(c.req.header('authorization'))

  try {
    const res = await runEvaluation(draft, riskBudgetUsd, venuePref, wallet, mode)
    if (!res.ok) return fail(c, res.status, res.code, res.message)
    return c.json(res.value)
  } catch (error) {
    console.error('lens evaluate failed', error)
    return upstreamDown(c)
  }
})

lens.post('/lens/journal', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to save, practice, or track setups.')

  const body = (await c.req.json().catch(() => null)) as {
    decision?: unknown
    draft?: unknown
    mode?: unknown
    openPractice?: unknown
    riskBudgetUsd?: unknown
    txSignature?: unknown
    venue?: unknown
  } | null

  const draft = parseDraftBody(body?.draft)
  const VALID_DECISIONS: readonly LensDecision[] = [
    'skipped',
    'practice',
    'limit',
    'executed',
    'prepared',
    'submitted',
    'confirmed',
    'cancelled',
    'failed',
    'unknown',
  ]
  const decision =
    typeof body?.decision === 'string' && (VALID_DECISIONS as readonly string[]).includes(body.decision)
      ? (body.decision as LensDecision)
      : null
  if (!draft || !decision) {
    return fail(c, 400, 'bad_request', 'Include the setup draft and decision.')
  }

  const riskBudgetUsd =
    typeof body?.riskBudgetUsd === 'number' && Number.isFinite(body.riskBudgetUsd) && body.riskBudgetUsd > 0
      ? Math.min(body.riskBudgetUsd, 1_000)
      : 10
  const venuePref: 'auto' | LensVenue = body?.venue === 'perp' || body?.venue === 'spot' ? body.venue : 'auto'
  const mode = body?.mode === 'smart' || body?.mode === 'pro' ? body.mode : 'protect'

  const res = await runEvaluation(draft, riskBudgetUsd, venuePref, wallet, mode)
  if (!res.ok) return fail(c, res.status, res.code, res.message)
  const ev = res.value
  const now = Date.now()
  let practiceId: string | null = null

  if (decision === 'practice' && body?.openPractice !== false) {
    if (!ev.marketSizing.ok || !ev.marketSizing.notionalUsd || !ev.marketSizing.quantity) {
      return fail(c, 422, 'cannot_size', ev.marketSizing.reason ?? 'Set a valid stop-loss to open a practice trade.')
    }
    const book = bookOf(wallet)
    if (ev.asset.activeVenue === 'perp' && ev.asset.perpSymbol) {
      const markets = await perpMarkets().catch(() => [] as PerpMarket[])
      const market = markets.find((m) => m.symbol === ev.asset.perpSymbol)
      if (!market) return fail(c, 404, 'no_market', 'Phoenix market is currently unavailable.')
      const marginUsd = Math.floor((ev.marketSizing.marginUsd ?? 0) * 100) / 100
      const leverage = ev.marketSizing.safeLeverage ?? 1
      const plan = planOrder({
        leverage,
        marginUsd,
        mark: market.markPrice,
        mode,
        side: draft.side,
        stopLoss: draft.stopLoss,
        takeProfit: activeTargetOf(draft),
        takerFee: market.takerFee,
        venueMaxLeverage: market.maxLeverage,
      })
      if (!plan.ok) return fail(c, 422, plan.code, plan.message)
      if (book.cashUsd < marginUsd + plan.feeUsd) {
        return fail(c, 409, 'low_practice_cash', `Practice cash left is $${book.cashUsd.toFixed(2)}.`)
      }
      practiceId = randomUUID()
      saveBook(wallet, {
        ...book,
        cashUsd: book.cashUsd - marginUsd - plan.feeUsd,
        perps: [
          ...(book.perps ?? []),
          {
            entry: market.markPrice,
            id: practiceId,
            leverage,
            liquidation: liquidationPrice(draft.side, market.markPrice, leverage, market.maintenancePct),
            marginUsd,
            openedAt: now,
            side: draft.side,
            size: plan.quantity,
            stopLoss: draft.stopLoss,
            symbol: market.symbol,
            takeProfit: activeTargetOf(draft),
          },
        ],
      })
    } else if (ev.asset.mint) {
      const usd = Math.min(ev.marketSizing.notionalUsd, book.cashUsd)
      if (usd < 1) return fail(c, 409, 'low_practice_cash', `Practice cash left is $${book.cashUsd.toFixed(2)}.`)
      const next = applyBuy(book, {
        at: now,
        mint: ev.asset.mint,
        symbol: ev.asset.symbol,
        tokens: usd / ev.asset.priceUsd,
        usd,
      })
      if (!next) return fail(c, 409, 'low_practice_cash', 'Not enough practice cash for this setup.')
      practiceId = `spot:${ev.asset.mint}:${now}`
      saveBook(wallet, next)
    }
  }

  const sizingUsed = decision === 'limit' && ev.limitSizing ? ev.limitSizing : ev.marketSizing
  const entry: LensJournalEntry = {
    arrivalPlan: {
      entryUsd: ev.asset.priceUsd,
      exitUsd: null,
      pnlUsd: null,
      state: 'pending',
    },
    arrivalPriceUsd: ev.asset.priceUsd,
    arrivalRR: ev.math.currentRR,
    callerPlan: {
      entryUsd: ev.math.entryRef ?? ev.asset.priceUsd,
      exitUsd: null,
      pnlUsd: null,
      state: 'pending',
    },
    createdAt: now,
    decision,
    draft: ev.draft,
    estimatedCostsUsd:
      sizingUsed.entryCostUsd !== null && sizingUsed.exitCostUsd !== null
        ? Number((sizingUsed.entryCostUsd + sizingUsed.exitCostUsd).toFixed(2))
        : null,
    id: randomUUID(),
    mint: ev.asset.mint,
    notified: false,
    notionalUsd: sizingUsed.notionalUsd,
    originalRR: ev.math.originalRR,
    perpSymbol: ev.asset.perpSymbol,
    practiceId,
    resolvedAt: null,
    riskBudgetUsd: sizingUsed.effectiveRiskUsd || riskBudgetUsd,
    savedBySkipUsd: null,
    symbol: ev.asset.symbol,
    txSignature: typeof body?.txSignature === 'string' ? body.txSignature : null,
    userOutcomeNote: null,
    venue: ev.asset.activeVenue,
    wasLateAtImport: ev.lifecycle.status === 'late_drifted' || ev.lifecycle.status === 'already_played_out',
  }

  addJournalEntry(wallet, entry)
  return c.json({ entry, evaluation: ev })
})

lens.patch('/lens/journal/:id', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to update your Trade Lens journal.')

  const body = (await c.req.json().catch(() => null)) as {
    decision?: unknown
    txSignature?: unknown
    userOutcomeNote?: unknown
  } | null

  const TRANSITIONS: readonly LensDecision[] = ['prepared', 'submitted', 'confirmed', 'cancelled', 'failed', 'unknown']
  const nextDecision =
    typeof body?.decision === 'string' && (TRANSITIONS as readonly string[]).includes(body.decision)
      ? (body.decision as LensDecision)
      : null
  if (!nextDecision) {
    return fail(c, 400, 'bad_request', 'Provide a valid execution state.')
  }

  const id = c.req.param('id')
  const updated = updateJournalEntry(wallet, id, (current) => ({
    ...current,
    decision: nextDecision,
    txSignature:
      typeof body?.txSignature === 'string' && body.txSignature.trim() ? body.txSignature.trim() : current.txSignature,
    userOutcomeNote:
      typeof body?.userOutcomeNote === 'string' ? body.userOutcomeNote.slice(0, 240) : current.userOutcomeNote,
  }))
  if (!updated) return fail(c, 404, 'not_found', 'Journal entry not found.')
  return c.json({ entry: updated })
})

lens.get('/lens/journal', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to view your Trade Lens journal.')

  const entries = journalOf(wallet)
    .map((e) => (e.decision === 'executed' && !e.txSignature ? { ...e, decision: 'legacy' as const } : e))
    .map(enrichJournalOutcome)
  const callers = buildCallerScorecards(entries)
  const skippedSavedUsd = entries.reduce(
    (sum, e) => sum + (e.savedBySkipUsd && e.savedBySkipUsd > 0 ? e.savedBySkipUsd : 0),
    0,
  )
  const activeCount = entries.filter((e) => e.resolvedAt === null).length

  return c.json({
    callers,
    entries,
    summary: {
      activeCount,
      skippedSavedUsd: Number(skippedSavedUsd.toFixed(2)),
      totalImported: entries.length,
    },
  } satisfies LensJournalResponse)
})

lens.post('/lens/share', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { draft?: unknown } | null
  const draft = parseDraftBody(body?.draft)
  if (!draft) return fail(c, 400, 'bad_draft', 'Provide a valid trading setup to share.')

  const wallet = await walletFromRequest(c.req.header('authorization'))
  const user = wallet ? findUser(wallet) : null
  const res = await runEvaluation(draft, 10, 'auto', wallet)
  if (!res.ok) return fail(c, res.status, res.code, res.message)

  const id = randomBytes(6).toString('base64url')
  const now = Date.now()
  const sharedDraft: LensDraftView = {
    ...draft,
    signalTimestampMs: draft.signalTimestampMs ?? now,
    sourceTag: draft.sourceTag ?? (user?.handle ? `@${user.handle}` : (user?.skrName ?? null)),
  }
  const snapshot: LensShareSnapshot = {
    createdAt: now,
    creatorHandle: user?.handle ? `@${user.handle}` : (user?.skrName ?? null),
    deepLink: `pulse://lens?id=${encodeURIComponent(id)}`,
    draft: sharedDraft,
    id,
    priceAtShareUsd: res.value.asset.priceUsd,
    symbol: res.value.asset.symbol,
  }
  saveShareSnapshot(snapshot)
  return c.json(snapshot)
})

lens.get('/lens/share/:id', async (c) => {
  const snapshot = findShareSnapshot(c.req.param('id'))
  if (!snapshot) return fail(c, 404, 'not_found', 'This shared Trade Lens link was not found or has expired.')

  const wallet = await walletFromRequest(c.req.header('authorization'))
  const res = await runEvaluation(snapshot.draft, 10, 'auto', wallet)
  if (!res.ok) return fail(c, res.status, res.code, res.message)

  return c.json({
    evaluation: res.value,
    snapshot,
  } satisfies LensShareDetailResponse)
})

/** L4: Watch entry — notify once when live price enters the setup entry band and the plan still passes. */
lens.get('/lens/watch-entry', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to view your watched entries.')
  return c.json({ watches: listEntryWatches(wallet) })
})

lens.post('/lens/watch-entry', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to watch an entry zone.')
  const body = (await c.req.json().catch(() => null)) as {
    draft?: unknown
    riskBudgetUsd?: unknown
    venue?: unknown
  } | null
  const draft = parseDraftBody(body?.draft)
  if (!draft) return fail(c, 400, 'bad_draft', 'Provide a valid setup to watch.')
  const riskBudgetUsd =
    typeof body?.riskBudgetUsd === 'number' && Number.isFinite(body.riskBudgetUsd) && body.riskBudgetUsd > 0
      ? Math.min(body.riskBudgetUsd, 1_000)
      : 10
  const venuePref: 'auto' | LensVenue = body?.venue === 'perp' || body?.venue === 'spot' ? body.venue : 'auto'
  const res = await runEvaluation(draft, riskBudgetUsd, venuePref, wallet)
  if (!res.ok) return fail(c, res.status, res.code, res.message)
  const ev = res.value
  const band = ev.math.entryBand
  if (!band) return fail(c, 422, 'no_entry_band', 'Add an entry price or range before watching entry.')
  const now = Date.now()
  const watch: LensEntryWatch = {
    active: true,
    createdAt: now,
    draft: ev.draft,
    entryHigh: band[1],
    entryLow: band[0],
    expiresAt: now + 48 * 3_600_000,
    firedAt: null,
    id: randomUUID(),
    mint: ev.asset.mint,
    perpSymbol: ev.asset.perpSymbol,
    riskBudgetUsd,
    side: ev.draft.side,
    symbol: ev.asset.symbol,
    user: wallet,
  }
  addEntryWatch(wallet, watch)
  return c.json({ watch }, 201)
})

lens.delete('/lens/watch-entry/:id', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  const ok = deleteEntryWatch(wallet, c.req.param('id'))
  if (!ok) return fail(c, 404, 'not_found', 'Watched entry not found.')
  return c.json({ ok: true })
})

/** L5: Fresh-quote approval gate — re-evaluates live price & Plan Check right before wallet approval. */
lens.post('/lens/approve', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    draft?: unknown
    maxDriftPct?: unknown
    mode?: unknown
    reviewedPriceUsd?: unknown
    riskBudgetUsd?: unknown
    venue?: unknown
  } | null
  const draft = parseDraftBody(body?.draft)
  const reviewedPriceUsd =
    typeof body?.reviewedPriceUsd === 'number' && Number.isFinite(body.reviewedPriceUsd) ? body.reviewedPriceUsd : 0
  if (!draft || !(reviewedPriceUsd > 0)) {
    return fail(c, 400, 'bad_request', 'Provide the draft and reviewed price.')
  }
  const riskBudgetUsd =
    typeof body?.riskBudgetUsd === 'number' && Number.isFinite(body.riskBudgetUsd) && body.riskBudgetUsd > 0
      ? Math.min(body.riskBudgetUsd, 1_000)
      : 10
  const venuePref: 'auto' | LensVenue = body?.venue === 'perp' || body?.venue === 'spot' ? body.venue : 'auto'
  const mode = body?.mode === 'smart' || body?.mode === 'pro' ? body.mode : 'protect'
  const maxDriftPct =
    typeof body?.maxDriftPct === 'number' && Number.isFinite(body.maxDriftPct) && body.maxDriftPct > 0
      ? Math.min(body.maxDriftPct, 10)
      : 1.5
  const wallet = await walletFromRequest(c.req.header('authorization'))
  const res = await runEvaluation(draft, riskBudgetUsd, venuePref, wallet, mode)
  if (!res.ok) return fail(c, res.status, res.code, res.message)
  const cmp = compareApprovalSnapshot(reviewedPriceUsd, res.value, maxDriftPct)
  return c.json({
    changes: cmp.changes,
    driftExceeded: cmp.driftExceeded,
    freshEvaluation: res.value,
    ok: cmp.ok,
  } satisfies LensApproveResponse)
})

/** L8: Lens my position — computes exact SL & TP for an already-held spot or perp position from a risk budget. */
lens.post('/lens/position-plan', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    entryPriceUsd?: unknown
    quantity?: unknown
    riskBudgetUsd?: unknown
    rrMultiple?: unknown
    side?: unknown
    symbolOrMint?: unknown
    venue?: unknown
  } | null
  const symbolOrMint = typeof body?.symbolOrMint === 'string' ? body.symbolOrMint.trim() : ''
  const side = body?.side === 'short' ? 'short' : 'long'
  const entryPriceUsd = typeof body?.entryPriceUsd === 'number' ? body.entryPriceUsd : 0
  const quantity = typeof body?.quantity === 'number' ? body.quantity : 0
  const riskBudgetUsd = typeof body?.riskBudgetUsd === 'number' ? body.riskBudgetUsd : 10
  const rrMultiple = typeof body?.rrMultiple === 'number' && body.rrMultiple > 0 ? Math.min(body.rrMultiple, 10) : 2
  if (!symbolOrMint) return fail(c, 400, 'bad_request', 'Specify the token symbol or mint address.')

  const computed = computePositionPlan({ entryPriceUsd, quantity, riskBudgetUsd, rrMultiple, side })
  if (!computed.ok) return fail(c, 422, 'invalid_position', computed.reason)

  const draft: SetupDraft = {
    activeTargetIndex: 0,
    callerLeverage: null,
    entry: entryPriceUsd,
    parseConfidence: 'high',
    side,
    signalTimestampMs: Date.now(),
    sourceTag: 'My position',
    stopLoss: computed.stopLoss,
    symbolOrMint,
    targets: [computed.takeProfit],
  }
  const venuePref: 'auto' | LensVenue = body?.venue === 'perp' || body?.venue === 'spot' ? body.venue : 'auto'
  const wallet = await walletFromRequest(c.req.header('authorization'))
  const res = await runEvaluation(draft, riskBudgetUsd, venuePref, wallet)
  if (!res.ok) return fail(c, res.status, res.code, res.message)
  return c.json({ computed, evaluation: res.value })
})

/** J3: Weekly discipline report + opt-out toggle. */
lens.get('/lens/weekly', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to view your weekly report.')
  return c.json(buildWeeklyDisciplineReport(journalOf(wallet), Date.now(), isWeeklyReportOptedOut(wallet)))
})

lens.put('/lens/weekly/prefs', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  const body = (await c.req.json().catch(() => null)) as { optOut?: unknown } | null
  const optOut = Boolean(body?.optOut)
  setWeeklyReportOptOut(wallet, optOut)
  return c.json({ optOut })
})
