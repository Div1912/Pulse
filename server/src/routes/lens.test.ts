import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const tmp = mkdtempSync(join(tmpdir(), 'pulse-lens-test-'))
process.env.LENS_FILE = join(tmp, 'lens.json')
process.env.PRACTICE_FILE = join(tmp, 'practice.json')

const WALLET = '7xQp111111111111111111111111111111111111f3Lm'

vi.mock('../env', () => ({
  env: {
    coingeckoBase: 'https://api.coingecko.com/api/v3',
    coingeckoHeader: 'x-cg-demo-api-key',
    coingeckoKey: 'test',
    groqKey: null,
    groqModel: 'meta-llama/llama-4-scout-17b-16e-instruct',
    jwtSecret: 'test-jwt-secret-key-for-lens-tests',
    jupiterKey: null,
    port: 8787,
    siwsDomain: 'pulse',
    solanaRpc: 'https://api.mainnet-beta.solana.com',
  },
}))
vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer ok' ? WALLET : null),
}))
vi.mock('../services/smart-money', () => ({
  smartTokensNow: () => [],
}))

import { resetPersistence } from '../persist'
import { resetLensStore } from '../services/lens-store'
import { bookOf, resetBook } from '../services/practice-store'

vi.mock('../services/phoenix', () => ({
  perpCandles: vi.fn(async () => [
    [1_700_000_060, 100, 101, 99.8, 100.5, 500],
    [1_700_000_360, 100.5, 106.2, 100.4, 106, 800],
  ]),
  perpMarkets: vi.fn(async () => [
    {
      baseLotsDecimals: 2,
      change24hPct: 4.5,
      fundingIntervalHours: 1,
      fundingPerInterval: 0.0001,
      isolatedOnly: true,
      maintenancePct: 50,
      makerFee: 0.0002,
      markPrice: 106,
      maxLeverage: 20,
      name: 'Solana Perp',
      openInterestUsd: 12_000_000,
      status: 'active',
      symbol: 'SOL-PERP',
      takerFee: 0.0005,
      tickSize: 0.01,
      volume24hUsd: 45_000_000,
    },
  ]),
}))

vi.mock('../services/coingecko/rest', () => ({
  perpLogos: vi.fn(async () => ({ 'SOL-PERP': 'https://img.example/sol.png' })),
  poolOhlcv: vi.fn(async () => ({ value: { data: { attributes: { ohlcv_list: [] } } } })),
  searchPools: vi.fn(async () => ({ value: { data: [], included: [] } })),
  tokenInfo: vi.fn(async () => ({
    at: Date.now(),
    value: {
      data: {
        attributes: {
          gt_score: 88,
          holders: { count: 50000, top_10: '18.5' },
          image_url: 'https://img.example/sol.png',
          is_honeypot: 'no',
          mint_authority: 'no',
          name: 'Solana',
          symbol: 'SOL',
        },
      },
    },
  })),
  tokenPools: vi.fn(async () => ({
    at: Date.now(),
    value: {
      data: [
        {
          attributes: {
            address: 'pool_sol_usdc',
            base_token_price_usd: '106.00',
            fdv_usd: '50000000000',
            name: 'SOL / USDC',
            pool_created_at: '2024-01-01T00:00:00Z',
            price_change_percentage: { h1: '2.1', h24: '4.5' },
            reserve_in_usd: '25000000',
            transactions: { h1: { buyers: 400, buys: 600, sellers: 350, sells: 500 } },
            volume_usd: { h24: '90000000' },
          },
          id: 'solana_pool_sol_usdc',
          relationships: { base_token: { data: { id: 'solana_So11111111111111111111111111111111111111112' } } },
        },
      ],
    },
  })),
}))

import { isWatchableLensEntry } from '../services/lens-watcher'
import { lens } from './lens'

function authHeader() {
  return { authorization: 'Bearer ok' }
}

describe('lens routes', () => {
  const app = new Hono()
  app.route('/', lens)

  beforeEach(() => {
    resetPersistence()
    resetLensStore()
    resetBook(WALLET)
  })

  it('parses text signal and evaluates degraded R:R + limit sizing on SOL', async () => {
    const parseRes = await app.request('/lens/parse', {
      body: JSON.stringify({ text: 'SOL LONG\nEntry: $100\nTarget: $110\nStop loss: $95\nvia @alpha_sol' }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(parseRes.status).toBe(200)
    const parsed = (await parseRes.json()) as { draft: Record<string, unknown> }

    const evalRes = await app.request('/lens/evaluate', {
      body: JSON.stringify({ draft: parsed.draft, riskBudgetUsd: 10 }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(evalRes.status).toBe(200)
    const ev = (await evalRes.json()) as {
      asset: { activeVenue: string; availableVenues: string[]; priceUsd: number }
      lifecycle: { status: string; canLimitAtOriginalEntry: boolean }
      math: { originalRR: number; currentRR: number }
      limitSizing: { ok: boolean; expectedGainAtTpUsd: number } | null
    }
    expect(ev.asset.activeVenue).toBe('perp')
    expect(ev.asset.availableVenues).toEqual(['perp', 'spot'])
    expect(ev.asset.priceUsd).toBe(106)
    expect(ev.math.originalRR).toBeCloseTo(2.0, 4)
    expect(ev.math.currentRR).toBeCloseTo(4 / 11, 4)
    expect(ev.lifecycle.status).toBe('late_drifted')
    expect(ev.lifecycle.canLimitAtOriginalEntry).toBe(true)
    expect(ev.limitSizing?.ok).toBe(true)
  })

  it('opens a Practice perp position and logs journal + caller stats on POST /lens/journal', async () => {
    const headers = { ...authHeader(), 'content-type': 'application/json' }
    const draft = {
      activeTargetIndex: 0,
      callerLeverage: 5,
      entry: 100,
      parseConfidence: 'high',
      side: 'long',
      signalTimestampMs: null,
      sourceTag: '@alpha_sol',
      stopLoss: 95,
      symbolOrMint: 'SOL',
      targets: [115],
    }

    const res = await app.request('/lens/journal', {
      body: JSON.stringify({ decision: 'practice', draft, riskBudgetUsd: 10 }),
      headers,
      method: 'POST',
    })
    expect(res.status).toBe(200)
    const book = bookOf(WALLET)
    expect(book.perps?.length).toBe(1)
    expect(book.perps?.[0]?.stopLoss).toBe(95)
    expect(book.perps?.[0]?.takeProfit).toBe(115)

    const journalRes = await app.request('/lens/journal', { headers })
    expect(journalRes.status).toBe(200)
    const journal = (await journalRes.json()) as {
      callers: { sourceTag: string; importedCount: number; lateSharePct: number; winPct: number | null }[]
      entries: unknown[]
    }
    expect(journal.entries.length).toBe(1)
    expect(journal.callers[0]).toMatchObject({
      importedCount: 1,
      lateSharePct: 100,
      sourceTag: '@alpha_sol',
      winPct: null,
    })
  })

  it('creates and loads a timestamped shareable setup snapshot', async () => {
    const createRes = await app.request('/lens/share', {
      body: JSON.stringify({
        draft: {
          activeTargetIndex: 0,
          callerLeverage: null,
          entry: 100,
          parseConfidence: 'high',
          side: 'long',
          signalTimestampMs: null,
          sourceTag: '@pulse_trader',
          stopLoss: 95,
          symbolOrMint: 'SOL',
          targets: [110],
        },
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(createRes.status).toBe(200)
    const snap = (await createRes.json()) as { id: string; deepLink: string; priceAtShareUsd: number }
    expect(snap.deepLink).toContain('pulse://lens?id=')
    expect(snap.priceAtShareUsd).toBe(106)

    const getRes = await app.request(`/lens/share/${snap.id}`)
    expect(getRes.status).toBe(200)
  })

  it('tracks honest execution state transitions (prepared -> cancelled / confirmed) and filters watcher rows (0.3, 0.4)', async () => {
    const headers = { ...authHeader(), 'content-type': 'application/json' }
    const draft = {
      activeTargetIndex: 0,
      callerLeverage: null,
      entry: 100,
      parseConfidence: 'high',
      side: 'long',
      signalTimestampMs: 1_700_000_000_000,
      sourceTag: '@honest_tester',
      stopLoss: 95,
      symbolOrMint: 'SOL',
      targets: [115],
    }

    const prepRes = await app.request('/lens/journal', {
      body: JSON.stringify({ decision: 'prepared', draft, riskBudgetUsd: 10, venue: 'spot' }),
      headers,
      method: 'POST',
    })
    expect(prepRes.status).toBe(200)
    const { entry: prepared } = (await prepRes.json()) as {
      entry: { id: string; decision: string; resolvedAt: null; txSignature: null }
    }
    expect(prepared.decision).toBe('prepared')
    expect(isWatchableLensEntry(prepared as never)).toBe(false)

    // Cancelling in wallet marks entry cancelled and keeps it out of watcher.
    const cancelRes = await app.request(`/lens/journal/${prepared.id}`, {
      body: JSON.stringify({ decision: 'cancelled' }),
      headers,
      method: 'PATCH',
    })
    expect(cancelRes.status).toBe(200)
    const { entry: cancelled } = (await cancelRes.json()) as { entry: { decision: string } }
    expect(cancelled.decision).toBe('cancelled')
    expect(isWatchableLensEntry(cancelled as never)).toBe(false)

    // Confirming with signature makes it watchable.
    const confirmRes = await app.request(`/lens/journal/${prepared.id}`, {
      body: JSON.stringify({ decision: 'confirmed', txSignature: '5sigConfirmed1111111111111111111111111111111' }),
      headers,
      method: 'PATCH',
    })
    expect(confirmRes.status).toBe(200)
    const { entry: confirmed } = (await confirmRes.json()) as { entry: { decision: string; txSignature: string } }
    expect(confirmed.decision).toBe('confirmed')
    expect(confirmed.txSignature).toBe('5sigConfirmed1111111111111111111111111111111')
    expect(isWatchableLensEntry(confirmed as never)).toBe(true)

    // Legacy `executed` without signature migrates lazily to `legacy` and is not watched.
    const legacyRes = await app.request('/lens/journal', {
      body: JSON.stringify({ decision: 'executed', draft, riskBudgetUsd: 10, venue: 'spot' }),
      headers,
      method: 'POST',
    })
    expect(legacyRes.status).toBe(200)
    const listRes = await app.request('/lens/journal', { headers })
    const listed = (await listRes.json()) as { entries: { decision: string; txSignature: string | null }[] }
    const legacyRow = listed.entries.find((e) => e.txSignature === null && e.decision === 'legacy')
    expect(legacyRow).toBeDefined()
    expect(isWatchableLensEntry(legacyRow as never)).toBe(false)
  })
})
