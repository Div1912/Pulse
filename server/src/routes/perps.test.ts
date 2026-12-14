import { describe, expect, it, vi } from 'vitest'

const WALLET = 'W1111111111111111111111111111111111111111'
vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer ok' ? WALLET : null),
}))
vi.mock('../services/jupiter-build', () => ({ waitForConfirmation: async () => true }))
vi.mock('../services/jupiter', () => ({ USDC_MINT: 'usdc' }))
vi.mock('../services/solana-rpc', () => ({ tokenBalanceRaw: async () => 100_000_000n }))
vi.mock('../services/trade-store', () => ({ tradesOf: () => [] }))
vi.mock('../services/user-store', () => ({ findUser: () => null }))
vi.mock('../services/transfer-build', () => ({ sendSigned: async () => 'sig' }))
const logged: unknown[] = []
vi.mock('../services/perp-store', () => ({
  allPerpWallets: () => [],
  logPerp: (e: unknown) => logged.push(e),
  perpLogsOf: () => [],
}))
vi.mock('../services/alert-store', () => ({ addAlert: () => undefined, pushTokenOf: () => null }))
vi.mock('../services/push', () => ({ sendPush: async () => undefined }))
const prefs = { execution: 'market' as 'market' | 'limit', feeBudgetUsd: null as number | null }
vi.mock('../services/perp-prefs', () => ({
  perpPrefsOf: () => prefs,
  setPerpPrefs: (_w: string, p: object) => Object.assign(prefs, p),
}))
const committed: string[] = []
vi.mock('../services/perp-shadow-engine', () => ({
  beginCapture: async () => true,
  commitCapture: (id: string) => committed.push(id),
}))
const shadows: unknown[] = []
vi.mock('../services/perp-shadow-store', () => ({ perpShadowsOf: () => shadows }))
vi.mock('../services/practice-store', () => ({ bookOf: () => ({ cashUsd: 400 }) }))

const SOL = {
  baseLotsDecimals: 2,
  makerFee: 0.0001,
  maintenancePct: 50,
  markPrice: 100,
  maxLeverage: 20,
  symbol: 'SOL',
  takerFee: 0.0005,
  tickSize: 0.01,
}
const state = { free: 200 as number | null, registered: true }
const buildOpen = vi.fn(async (_args: unknown) => ({ liquidationPrice: 60, transaction: 'tx' }))
vi.mock('../services/coingecko/rest', () => ({ perpLogos: async () => ({ SOL: 'sol.png' }) }))

vi.mock('../services/phoenix', () => ({
  accountView: () => ({ freeUsd: state.free, orders: [], positions: [], registered: state.registered }),
  bookNow: async () => ({ asks: [[100.1, 5]], at: 0, bids: [[99.9, 5]], mid: 100 }),
  buildCancel: async () => 'tx',
  buildLimitOpen: async () => 'limit-tx',
  buildClose: async () => 'tx',
  buildDeposit: async () => 'tx',
  buildOpen: (a: unknown) => buildOpen(a),
  buildRegister: async () => 'tx',
  buildWithdraw: async () => 'tx',
  isCandleRange: (r: string) => ['1h', '4h', '1d', '7d', '30d'].includes(r),
  perpCandles: async () => [[1, 1, 2, 0.5, 1.5, 3]],
  perpMarket: async (s: string) => (s === 'SOL' ? SOL : null),
  perpMarkets: async () => [SOL],
  PhoenixInputError: class extends Error {},
  sendRegister: async () => 'sig',
  traderState: async () => ({}),
}))

const { perps } = await import('./perps')

const post = (path: string, body: unknown) =>
  perps.request(path, {
    body: JSON.stringify(body),
    headers: { authorization: 'Bearer ok', 'content-type': 'application/json' },
    method: 'POST',
  })

const order = {
  leverage: 2,
  marginUsd: 50,
  mode: 'protect',
  side: 'long',
  stopLoss: 90,
  symbol: 'SOL',
  takeProfit: 120,
}

describe('perps routes', () => {
  it('summarises a valid order before signing', async () => {
    const res = await post('/perps/open/build', order)
    expect(res.status).toBe(200)
    const q = (await res.json()) as { liquidationPrice: number; notionalUsd: number; secondConfirm: boolean }
    expect(q.notionalUsd).toBe(100)
    expect(q.liquidationPrice).toBe(60)
    expect(q.secondConfirm).toBe(false)
  })

  it('refuses a stop past liquidation, low collateral and no account', async () => {
    buildOpen.mockResolvedValueOnce({ liquidationPrice: 95, transaction: 'tx' })
    expect((await post('/perps/open/build', order)).status).toBe(422)
    state.free = 10
    expect((await post('/perps/open/build', order)).status).toBe(409)
    state.free = 200
    state.registered = false
    expect((await post('/perps/open/build', order)).status).toBe(409)
    state.registered = true
  })

  it('asks twice above 5x and logs confirmed transactions', async () => {
    const q = (await (await post('/perps/open/build', { ...order, leverage: 8, mode: 'smart' })).json()) as {
      requestId: string
      secondConfirm: boolean
    }
    expect(q.secondConfirm).toBe(true)
    const sent = await post('/perps/submit', { requestId: q.requestId, signedTransaction: 'signed' })
    expect(((await sent.json()) as { status: string }).status).toBe('success')
    expect(logged).toHaveLength(1)
    expect(committed).toEqual([q.requestId])
    expect((await post('/perps/submit', { requestId: q.requestId, signedTransaction: 'signed' })).status).toBe(410)
  })

  it('serves chart candles and rejects unknown ranges and markets', async () => {
    const ok = await perps.request('/perps/candles?symbol=SOL&tf=1h')
    expect(ok.status).toBe(200)
    expect((await ok.json()).candles).toHaveLength(1)
    expect((await perps.request('/perps/candles?symbol=SOL&tf=9y')).status).toBe(400)
    expect((await perps.request('/perps/candles?symbol=NOPE&tf=1h')).status).toBe(404)
  })

  it('checks the wallet before a deposit', async () => {
    expect((await post('/perps/deposit/build', { amountUsd: 500 })).status).toBe(409)
    expect((await post('/perps/deposit/build', { amountUsd: 50 })).status).toBe(200)
  })
  it('stops at the fee budget in Protect and warns in Smart', async () => {
    prefs.feeBudgetUsd = 5
    shadows.push({
      actual: { avgPrice: 100, feeUsd: 4.99, size: 1, verified: true },
      arrival: { at: Date.now(), mid: 100 },
      fees: { taker: 0.0005 },
      size: 1,
    })
    const blocked = await post('/perps/open/build', order)
    expect(blocked.status).toBe(403)
    const warned = (await (await post('/perps/open/build', { ...order, mode: 'smart' })).json()) as {
      feeBudgetWarning: string | null
    }
    expect(warned.feeBudgetWarning).toMatch(/budget/)
    prefs.feeBudgetUsd = null
    shadows.length = 0
  })

  it('uses a post-only limit order when Smart prefers limit, never in Protect', async () => {
    prefs.execution = 'limit'
    const smart = (await (await post('/perps/open/build', { ...order, mode: 'smart' })).json()) as {
      execution: string
      limitPrice: number
      transaction: string
    }
    expect(smart).toMatchObject({ execution: 'limit', limitPrice: 99.9, transaction: 'limit-tx' })
    const protect = (await (await post('/perps/open/build', order)).json()) as { execution: string }
    expect(protect.execution).toBe('market')
    prefs.execution = 'market'
  })

  it('saves only allowed preferences', async () => {
    const put = (body: unknown) =>
      perps.request('/perps/prefs', {
        body: JSON.stringify(body),
        headers: { authorization: 'Bearer ok', 'content-type': 'application/json' },
        method: 'PUT',
      })
    expect((await put({ feeBudgetUsd: 7 })).status).toBe(400)
    expect(
      ((await (await put({ execution: 'limit', feeBudgetUsd: 10 })).json()) as { feeBudgetUsd: number }).feeBudgetUsd,
    ).toBe(10)
    Object.assign(prefs, { execution: 'market', feeBudgetUsd: null })
  })
})

describe('Risk-first orders', () => {
  const risk = { plannedLossUsd: 5, sizing: 'risk', stopPct: 2, symbol: 'SOL', targetPct: 6 }

  it('previews the position, margin, leverage and fees for a planned loss', async () => {
    const res = await post('/perps/risk/preview', { ...risk, mode: 'protect', side: 'long' })
    expect(res.status).toBe(200)
    const q = (await res.json()) as {
      ok: true
      plan: {
        grossRR: number
        lossAtStopUsd: number
        netRR: number
        notionalUsd: number
        quantity: number
        stopLoss: number
      }
    }
    expect(q.ok).toBe(true)
    expect(q.plan.quantity).toBe(2.38)
    expect(q.plan.stopLoss).toBe(98)
    expect(q.plan.lossAtStopUsd).toBeLessThanOrEqual(5)
    expect(q.plan.netRR).toBeLessThan(q.plan.grossRR)
  })

  it('previews against practice cash when asked', async () => {
    const q = (await (
      await post('/perps/risk/preview', { ...risk, mode: 'protect', practice: true, side: 'long' })
    ).json()) as {
      plan: { freeCollateralUsd: number }
    }
    expect(q.plan.freeCollateralUsd).toBe(400)
  })

  it('answers a refusal with the reason and what would fit, not an error', async () => {
    const res = await post('/perps/risk/preview', {
      ...risk,
      mode: 'protect',
      plannedLossUsd: 40,
      side: 'long',
      stopPct: 1,
    })
    expect(res.status).toBe(200)
    const q = (await res.json()) as { code: string; maxPlannedLossUsd: number | null; ok: false }
    expect(q.ok).toBe(false)
    expect(q.code).toBe('needs_more_collateral')
    expect(q.maxPlannedLossUsd).toBeGreaterThan(0)
  })

  it('says whether the price moved since the order was reviewed', async () => {
    const same = (await (
      await post('/perps/risk/preview', { ...risk, compareTo: { entryPrice: 100 }, mode: 'protect', side: 'long' })
    ).json()) as { drifted: boolean | null }
    expect(same.drifted).toBe(false)
    const moved = (await (
      await post('/perps/risk/preview', { ...risk, compareTo: { entryPrice: 101 }, mode: 'protect', side: 'long' })
    ).json()) as { drifted: boolean | null }
    expect(moved.drifted).toBe(true)
    const none = (await (await post('/perps/risk/preview', { ...risk, mode: 'protect', side: 'long' })).json()) as {
      drifted: boolean | null
    }
    expect(none.drifted).toBeNull()
  })

  it('needs a sign-in and a complete request', async () => {
    expect((await perps.request('/perps/risk/preview', { body: '{}', method: 'POST' })).status).toBe(401)
    expect((await post('/perps/risk/preview', { symbol: 'SOL' })).status).toBe(400)
    expect((await post('/perps/risk/preview', { ...risk, side: 'long', symbol: 'NOPE' })).status).toBe(404)
  })

  it('builds the order from the sized position through the same Phoenix build', async () => {
    buildOpen.mockClear()
    const res = await post('/perps/open/build', {
      ...risk,
      // margin-first fields are ignored for a Risk-first order
      leverage: 20,
      marginUsd: 5,
      mode: 'protect',
      side: 'long',
      stopLoss: 1,
      takeProfit: 500,
    })
    expect(res.status).toBe(200)
    const q = (await res.json()) as {
      leverage: number
      marginUsd: number
      notionalUsd: number
      risk: { quantity: number } | null
      stopLoss: number
      takeProfit: number
    }
    expect(q.risk?.quantity).toBe(2.38)
    expect(q.stopLoss).toBe(98)
    expect(q.takeProfit).toBe(106)
    expect(q.notionalUsd).toBeCloseTo(238, 2)
    expect(q.leverage).toBeLessThanOrEqual(3)
    const args = buildOpen.mock.calls[0]![0] as { marginUsd: number; quantity: number; stopLoss: number }
    expect(args.quantity).toBe(2.38)
    expect(args.stopLoss).toBe(98)
    expect(args.marginUsd).toBe(q.marginUsd)
  })

  it('keeps the Protect leverage cap, the account checks and the liquidation check', async () => {
    expect(
      (await post('/perps/open/build', { ...risk, mode: 'protect', plannedLossUsd: 40, side: 'long', stopPct: 1 }))
        .status,
    ).toBe(422)
    state.free = 3
    expect((await post('/perps/open/build', { ...risk, mode: 'protect', side: 'long' })).status).toBe(422)
    state.free = 200
    state.registered = false
    expect((await post('/perps/open/build', { ...risk, mode: 'protect', side: 'long' })).status).toBe(409)
    state.registered = true
    buildOpen.mockResolvedValueOnce({ liquidationPrice: 99, transaction: 'tx' })
    expect((await post('/perps/open/build', { ...risk, mode: 'protect', side: 'long' })).status).toBe(422)
  })

  it('still builds a margin-first order exactly as before, with no risk block', async () => {
    const q = (await (await post('/perps/open/build', order)).json()) as { notionalUsd: number; risk: unknown }
    expect(q.notionalUsd).toBe(100)
    expect(q.risk).toBeNull()
  })

  it('rejects a broken Risk-first body', async () => {
    expect((await post('/perps/open/build', { sizing: 'risk', side: 'long', symbol: 'SOL' })).status).toBe(400)
  })
})
