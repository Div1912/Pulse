import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { crankPlan, marketView, positionView } from '../../rules/pulse-markets'
import { encodeConfigParams, encodeMarketParams, parseDecimalPrice } from './admin'
import { ACCOUNT, decodeMarket, decodePosition, IX, payout, POSITION_OWNER_OFFSET, type MarketAccount } from './layout'
import { metaHash } from './meta-store'

const idl = JSON.parse(readFileSync(join(__dirname, '../../../../contracts/idl/pulse_markets.json'), 'utf8')) as {
  accounts: { discriminator: number[]; name: string }[]
  instructions: { discriminator: number[]; name: string }[]
}
const disc = (name: string) => idl.instructions.find((i) => i.name === name)?.discriminator
const accDisc = (name: string) => idl.accounts.find((a) => a.name.endsWith(name))?.discriminator

describe('layout matches the IDL', () => {
  it('instruction and account discriminators', () => {
    expect(IX.placeStake).toEqual(disc('place_stake'))
    expect(IX.claim).toEqual(disc('claim'))
    expect(IX.refund).toEqual(disc('refund'))
    expect(IX.finalizeManual).toEqual(disc('finalize_manual'))
    expect(IX.voidExpired).toEqual(disc('void_expired'))
    expect(IX.dispute).toEqual(disc('dispute'))
    expect(IX.snapshotStart).toEqual(disc('snapshot_start'))
    expect(IX.resolveOracle).toEqual(disc('resolve_oracle'))
    expect(IX.adminDecide).toEqual(disc('admin_decide'))
    expect(IX.collectFee).toEqual(disc('collect_fee'))
    expect(ACCOUNT.Market).toEqual(accDisc('Market'))
    expect(ACCOUNT.Position).toEqual(accDisc('Position'))
    expect(ACCOUNT.Config).toEqual(accDisc('Config'))
  })
})

/** Encodes a Market exactly like Borsh does in the program. */
function encodeMarket(m: Partial<MarketAccount> & { totals: bigint[]; metaHash?: Uint8Array }) {
  const out: number[] = [...ACCOUNT.Market]
  const push64 = (v: bigint) => {
    const b = new Uint8Array(8)
    new DataView(b.buffer).setBigInt64(0, v, true)
    out.push(...b)
  }
  const push32 = (v: number) => {
    const b = new Uint8Array(4)
    new DataView(b.buffer).setInt32(0, v, true)
    out.push(...b)
  }
  push64(m.id ?? 0n)
  out.push(...new Array(32).fill(1))
  out.push(m.kind === 'manual' ? 2 : m.kind === 'target' ? 1 : 0)
  out.push(m.outcomes ?? 2)
  out.push(...(m.metaHash ?? new Uint8Array(32)))
  for (let i = 0; i < 8; i++) out.push(...new Array(32).fill(i + 1))
  push64(25000n)
  push32(-2)
  for (let i = 0; i < 8; i++) push64(0n)
  for (let i = 0; i < 8; i++) push32(0)
  out.push(0)
  push64(BigInt(m.lockTs ?? 100))
  push64(BigInt(m.startTs ?? 100))
  push64(BigInt(m.endTs ?? 200))
  push64(BigInt(m.resolveDeadline ?? 300))
  for (let i = 0; i < 8; i++) push64(m.totals[i] ?? 0n)
  push64(m.totals.reduce((a, b) => a + b, 0n))
  out.push(m.status === 'resolved' ? 1 : m.status === 'voided' ? 2 : 0)
  out.push(m.winner ?? 0)
  out.push(200, 1) // fee 456 bps
  out.push(0)
  if (m.proposed === undefined || m.proposed === null) out.push(0)
  else out.push(1, m.proposed)
  push64(BigInt(m.disputeEnd ?? 0))
  out.push(m.disputed ? 1 : 0, 254, 253)
  return new Uint8Array(out)
}

describe('decoding', () => {
  it('reads a market', () => {
    const m = decodeMarket(encodeMarket({ id: 7n, kind: 'manual', outcomes: 3, proposed: 2, totals: [5n, 0n, 9n] }))
    expect(m).toMatchObject({
      feeBps: 456,
      id: 7n,
      kind: 'manual',
      lockTs: 100,
      outcomes: 3,
      proposed: 2,
      status: 'open',
      total: 14n,
    })
    expect(m?.totals).toEqual([5n, 0n, 9n])
    expect(m?.feeds).toHaveLength(3)
    expect(decodeMarket(new Uint8Array(64))).toBeNull()
  })

  it('reads a position', () => {
    const bytes = new Uint8Array([
      ...ACCOUNT.Position,
      ...new Array(32).fill(2),
      ...new Array(32).fill(3),
      1,
      10,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      1,
      255,
    ])
    expect(decodePosition(bytes)).toMatchObject({ amount: 10n, outcome: 1, settled: true })
    expect(POSITION_OWNER_OFFSET).toBe(40)
  })
})

describe('views', () => {
  const meta = { outcomes: ['BONK', 'WIF'], question: 'BONK vs WIF, next hour', symbols: ['BONK', 'WIF'] }
  const hash = metaHash(meta)

  it('shows pool shares and payout per dollar, and verifies the words against the hash', () => {
    const m = decodeMarket(
      encodeMarket({ lockTs: 1000, metaHash: hash, totals: [3_000_000n, 1_000_000n] }),
    ) as MarketAccount
    const v = marketView(m, meta, 6, 10)
    expect(v).toMatchObject({ phase: 'open', question: 'BONK vs WIF, next hour', totalUsd: 4, verified: true })
    expect(v.outcomes[0]).toMatchObject({ label: 'BONK', share: 0.75, totalUsd: 3 })
    expect(v.outcomes[1]?.payoutPerDollar).toBeCloseTo(3.86, 2) // 1 + 3*(1-0.0456)
    expect(marketView(m, { ...meta, question: 'changed' }, 6, 10).verified).toBe(false)
  })

  it('values positions in each state', () => {
    const open = decodeMarket(encodeMarket({ totals: [100n, 300n] })) as MarketAccount
    const won = { ...open, status: 'resolved' as const, winner: 0 }
    const pos = { amount: 100n, market: 'm', outcome: 0, owner: 'o', settled: false }
    expect(positionView(pos, open, null, 0)).toMatchObject({
      state: 'open',
      amountUsd: Number(payout(100n, 100n, 300n, 456)),
    })
    expect(positionView(pos, won, null, 0).state).toBe('won')
    expect(positionView({ ...pos, outcome: 1 }, won, null, 0)).toMatchObject({ amountUsd: 0, state: 'lost' })
    expect(positionView(pos, { ...open, status: 'voided' }, null, 0)).toMatchObject({ amountUsd: 100, state: 'refund' })
    expect(positionView({ ...pos, settled: true }, won, null, 0).state).toBe('paid')
  })

  it('plans oracle, manual, void, and fee-sweep crank steps', () => {
    const manual = decodeMarket(
      encodeMarket({ kind: 'manual', resolveDeadline: 300, totals: [1n, 1n] }),
    ) as MarketAccount
    expect(crankPlan([manual], 100)).toEqual([])
    expect(crankPlan([manual], 301)).toEqual([{ id: 0n, step: 'void' }])
    const proposed = { ...manual, disputeEnd: 250, proposed: 1 }
    expect(crankPlan([proposed], 249)).toEqual([])
    expect(crankPlan([proposed], 250)).toEqual([{ id: 0n, step: 'finalize' }])
    expect(crankPlan([{ ...proposed, disputed: true }], 260)).toEqual([])
    // Resolved market with losing pool sweeps fee once.
    expect(crankPlan([{ ...manual, status: 'resolved', winner: 0 }], 999)).toEqual([{ id: 0n, step: 'collectFee' }])
    expect(crankPlan([{ ...manual, feeTaken: true, status: 'resolved', winner: 0 }], 999)).toEqual([])

    // Price battle: snapshot at startTs, resolve at endTs (only when snapshotted), void past resolveDeadline.
    const battle = decodeMarket(
      encodeMarket({
        endTs: 200,
        id: 2n,
        kind: 'battle',
        lockTs: 100,
        resolveDeadline: 300,
        startTs: 100,
        totals: [5n, 5n],
      }),
    ) as MarketAccount
    expect(crankPlan([battle], 99)).toEqual([])
    expect(crankPlan([battle], 100)).toEqual([{ at: 100, feeds: battle.feeds, id: 2n, step: 'snapshot' }])
    expect(crankPlan([battle], 200)).toEqual([]) // missed snapshot window → waits for deadline to void
    expect(crankPlan([{ ...battle, snapshotDone: true }], 199)).toEqual([])
    expect(crankPlan([{ ...battle, snapshotDone: true }], 200)).toEqual([
      { at: 200, feeds: battle.feeds, id: 2n, step: 'resolve' },
    ])
    expect(crankPlan([battle], 301)).toEqual([{ id: 2n, step: 'void' }])

    // Price target: single feed resolved at endTs without needing a start snapshot.
    const target = decodeMarket(
      encodeMarket({
        endTs: 200,
        id: 3n,
        kind: 'target',
        lockTs: 100,
        resolveDeadline: 300,
        startTs: 100,
        totals: [5n, 5n],
      }),
    ) as MarketAccount
    expect(crankPlan([target], 199)).toEqual([])
    expect(crankPlan([target], 200)).toEqual([{ at: 200, feeds: [target.feeds[0]], id: 3n, step: 'resolve' }])
  })
})

describe('admin encoders', () => {
  it('match the Borsh sizes of ConfigParams and MarketParams', () => {
    const key = '11111111111111111111111111111111' as never
    const config = encodeConfigParams(IX.initConfig, {
      disputeSecs: 1,
      feeBps: 200,
      maxConfBps: 100,
      maxStake: 2n,
      maxStalenessSecs: 30,
      minStake: 1n,
      resolver: key,
      treasury: key,
    })
    expect(config.length).toBe(8 + 32 + 32 + 2 + 8 + 8 + 8 + 2 + 8)
    const market = encodeMarketParams({
      endTs: 3,
      feeds: ['ab'.repeat(32)],
      kind: 'battle',
      lockTs: 1,
      metaHash: new Uint8Array(32),
      outcomes: 2,
      resolveDeadline: 4,
      startTs: 2,
      targetExpo: -2,
      targetPrice: 5n,
    })
    expect(market.length).toBe(8 + 1 + 1 + 32 + 8 * 32 + 8 + 4 + 8 * 4)
    expect(market[10 + 32]).toBe(0xab)
    expect(parseDecimalPrice('250.50')).toEqual({ expo: -2, price: 25050n })
    expect(parseDecimalPrice('100')).toEqual({ expo: 0, price: 100n })
    expect(() => parseDecimalPrice('0')).toThrow()
    expect(() => parseDecimalPrice('-5')).toThrow()
  })
})

describe('token accounts', () => {
  it('derives the same associated token account as the transfer builder', async () => {
    const { vi } = await import('vitest')
    vi.doMock('../../env', () => ({ env: { jupiterKey: 'test', solanaRpc: 'http://rpc.test' } }))
    const { ataOf } = await import('../transfer-build')
    const { associatedTokenAddress, TOKEN_PROGRAM } = await import('./client')
    const { address } = await import('@solana/kit')
    const owner = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
    const mint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
    expect(await associatedTokenAddress(address(owner), address(mint))).toBe(await ataOf(owner, mint, TOKEN_PROGRAM))
  })
})
