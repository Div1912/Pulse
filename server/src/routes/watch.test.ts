import { beforeEach, describe, expect, it, vi } from 'vitest'

const WALLET = 'W1111111111111111111111111111111111111111'
const TOK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'

const sendPush = vi.fn(async () => undefined)
const accountFor = vi.fn()
const perpMarkets = vi.fn()
const bookOf = vi.fn()
const journalOf = vi.fn()
const exitsOf = vi.fn()
const activeExit = vi.fn()

vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer ok' ? WALLET : null),
}))
vi.mock('./perps', () => ({ accountFor }))
vi.mock('../services/phoenix', () => ({
  perpMarket: async () => ({ markPrice: 110 }),
  perpMarkets,
}))
vi.mock('../services/practice-store', () => ({ bookOf }))
vi.mock('../services/lens-store', () => ({ journalOf }))
vi.mock('../services/exit-store', () => ({ activeExit, exitsOf }))
vi.mock('../services/coingecko/rest', () => ({
  solPriceUsd: async () => ({ value: { solana: { usd: 100 } } }),
  tokenPools: async () => ({
    value: { data: [{ attributes: { base_token_price_usd: '2.0', reserve_in_usd: '100000' } }] },
  }),
  walletBalances: async () => ({ value: { data: { attributes: { balances: [] } } } }),
}))
vi.mock('../services/solana-rpc', () => ({ solBalanceLamports: async () => 0n }))
vi.mock('../services/alert-store', () => ({
  pushTokenOf: () => 'fcm:tok123456789012345678901234567890123456789012345678901234567890',
}))
vi.mock('../services/push', () => ({ sendPush }))
vi.mock('../persist', () => {
  const mem = new Map<string, string>()
  return {
    readJson: (file: string) => {
      const raw = mem.get(file)
      if (!raw) throw new Error('ENOENT')
      return JSON.parse(raw)
    },
    writeJson: (file: string, value: unknown) => mem.set(file, JSON.stringify(value)),
  }
})

const { resetWatchStore } = await import('../services/watch-store')
const { runWatchTick } = await import('../services/watch-engine')
const { watch } = await import('./watch')

describe('Trade Watch routes & engine', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetWatchStore()
    accountFor.mockResolvedValue({ positions: [] })
    perpMarkets.mockResolvedValue([
      {
        fundingIntervalHours: 1,
        fundingPerInterval: 0.002,
        markPrice: 108,
        symbol: 'SOL',
      },
    ])
    bookOf.mockReturnValue({
      cashUsd: 900,
      lots: [],
      perpCloses: [],
      perps: [
        {
          entry: 100,
          fundingGap: false,
          fundingUsd: 0.25,
          id: 'pp-1',
          leverage: 5,
          liquidation: 85,
          marginUsd: 100,
          openedAt: 1_000,
          side: 'long',
          size: 5,
          stopLoss: 95,
          symbol: 'SOL',
          takeProfit: 110,
        },
      ],
    })
    journalOf.mockReturnValue([
      {
        arrivalPlan: { pnlUsd: null, state: 'pending' },
        arrivalPriceUsd: 100,
        createdAt: 1_000,
        decision: 'skipped',
        draft: { activeTargetIndex: 0, side: 'long', stopLoss: 92, targets: [116] },
        id: 'lens-1',
        mint: TOK,
        notionalUsd: 200,
        perpSymbol: 'SOL',
        resolvedAt: null,
        riskBudgetUsd: 16,
        symbol: 'SOL',
      },
    ])
    exitsOf.mockReturnValue([])
    activeExit.mockReturnValue(null)
  })

  it('requires auth and lists practice + Skip & Track candidates', async () => {
    expect((await watch.request('/watch')).status).toBe(401)
    const res = await watch.request('/watch', { headers: { authorization: 'Bearer ok' } })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { candidates: { target: { kind: string; targetId: string } }[] }
    expect(body.candidates.map((c) => `${c.target.kind}:${c.target.targetId}`)).toEqual([
      'practice_perp:pp-1',
      'lens_track:lens-1',
    ])
  })

  it('starts an explicit-duration watch, pushes live updates on tick, expires cleanly, and supports stop', async () => {
    const startRes = await watch.request('/watch/start', {
      body: JSON.stringify({ durationMin: 15, kind: 'practice_perp', targetId: 'pp-1' }),
      headers: { authorization: 'Bearer ok', 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(startRes.status).toBe(200)
    const { session } = (await startRes.json()) as {
      session: { expiresAt: number; id: string; snapshot: { nearTp: boolean; title: string }; startedAt: number }
    }
    // 108 vs 110 TP -> 1.85% away -> nearTp warning!
    expect(session.snapshot.nearTp).toBe(true)
    expect(session.expiresAt - session.startedAt).toBe(15 * 60_000)

    // Advance past expiry and run tick -> marks expired & sends final push
    await runWatchTick(session.expiresAt + 1_000)
    expect(sendPush).toHaveBeenCalledTimes(1)
    expect(sendPush).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'trade_watch',
        tag: `watch_${session.id}`,
      }),
    )

    // Start lens_track and manually stop it
    const lensStart = await watch.request('/watch/start', {
      body: JSON.stringify({ durationMin: 60, kind: 'lens_track', targetId: 'lens-1' }),
      headers: { authorization: 'Bearer ok', 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(lensStart.status).toBe(200)
    const { session: lensSession } = (await lensStart.json()) as { session: { id: string } }

    const stopRes = await watch.request('/watch/stop', {
      body: JSON.stringify({ id: lensSession.id }),
      headers: { authorization: 'Bearer ok', 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(stopRes.status).toBe(200)
  })
})
