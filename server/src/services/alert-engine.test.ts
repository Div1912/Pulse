import { beforeEach, describe, expect, it, vi } from 'vitest'

const added: { type: string; title: string; user: string }[] = []
const seen = new Set<string>()
const pushes: string[] = []

vi.mock('../env', () => ({ env: { coingeckoHeader: 'x-cg-demo-api-key', coingeckoKey: 'k' } }))
vi.mock('./alert-store', () => ({
  addAlert: (a: { type: string; title: string; user: string }) => added.push(a),
  alertPrefs: () => ({ drop: true, followed: true, pull: true, summary: true }),
  hasSeenBuy: (_u: string, k: string) => seen.has(k),
  lastSummaryDay: () => null,
  markSeenBuy: (_u: string, k: string) => seen.add(k),
  markSummaryDay: () => undefined,
  pushTokenOf: () => 'token',
  recentFor: () => [],
  watchedUsers: () => ['USER'],
}))
vi.mock('./push', () => ({ sendPush: (p: { title: string }) => pushes.push(p.title) }))
vi.mock('./user-store', () => ({ listFollows: () => ['WHALEWALLET'] }))
vi.mock('./seeker-identity', () => ({ skrNameOf: () => 'orca.skr' }))
vi.mock('./smart-money', () => ({
  followedBuys: async () => [],
  smartTokensNow: () => [{ label: 'safe', mint: 'KITE', smartHolders: 2, symbol: 'KITE' }],
}))
vi.mock('./coingecko/rest', () => ({
  tokenPools: async () => ({
    value: { data: [{ attributes: { address: 'POOL', reserve_in_usd: '500000' } }] },
  }),
  walletBalances: async () => ({
    value: {
      data: {
        attributes: {
          balances: [{ address: 'KITE', price_usd: '0.04', symbol: 'KITE', token_type: 'spl', value_usd: '40' }],
        },
      },
    },
  }),
}))

const { checkUser, onTrade } = await import('./alert-engine')

describe('live trade alerts', () => {
  beforeEach(() => {
    added.length = 0
    pushes.length = 0
    seen.clear()
  })

  it('alerts a whale sell on a held token with the pool share', async () => {
    await checkUser('USER')
    onTrade({ at: Date.now(), kind: 'sell', pool: 'POOL', priceUsd: 0.04, tx: 'T', volumeUsd: 25_000, wallet: 'X' })
    expect(added).toEqual([
      expect.objectContaining({ title: '$KITE whale sold $25k', type: 'whale_sell', user: 'USER' }),
    ])
    expect(pushes).toEqual(['$KITE whale sold $25k'])
  })

  it('ignores small trades and unknown pools', async () => {
    await checkUser('USER')
    onTrade({ at: Date.now(), kind: 'sell', pool: 'POOL', priceUsd: 0.04, tx: 'T', volumeUsd: 400, wallet: 'X' })
    onTrade({ at: Date.now(), kind: 'sell', pool: 'OTHER', priceUsd: 0.04, tx: 'T', volumeUsd: 90_000, wallet: 'X' })
    expect(added).toEqual([])
  })

  it('alerts a followed wallet buy once, the moment it lands', async () => {
    await checkUser('USER')
    const buy = {
      at: Date.now(),
      kind: 'buy' as const,
      pool: 'POOL',
      priceUsd: 0.04,
      tx: 'T',
      volumeUsd: 2_000,
      wallet: 'WHALEWALLET',
    }
    onTrade(buy)
    onTrade({ ...buy, tx: 'T2' })
    expect(added).toEqual([expect.objectContaining({ title: 'orca.skr bought $KITE', type: 'followed_buy' })])
  })
})
