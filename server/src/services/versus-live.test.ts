import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.COINGECKO_API_KEY ??= 'test-key'
  process.env.JWT_SECRET ??= 'test-secret-must-be-long-enough-for-hs256'
})

import {
  DEFAULT_GUARD_PROGRAM_ID,
  encodeExecutePair,
  EXECUTE_PAIR_DISC,
  isGuardDeployed,
  parseGuardLogs,
  receiptPda,
  resetGuardDeployedCache,
  traderPda,
  VERSUS_SUBACCOUNT_A,
  VERSUS_SUBACCOUNT_B,
} from './versus-live'

describe('versus-live codec and log parser', () => {
  it('encodes execute_pair with exact 8-byte Anchor discriminator and 78-byte Borsh PairIntent', () => {
    const expectedDisc = createHash('sha256').update('global:execute_pair').digest().subarray(0, 8)
    expect(Buffer.from(EXECUTE_PAIR_DISC).equals(expectedDisc)).toBe(true)

    const bytes = encodeExecutePair({
      activeTraderBufferCount: 1,
      assetA: 0,
      assetB: 2,
      expirySlot: 482_000_000n,
      globalTraderIndexCount: 1,
      limitTicksA: 5600n,
      limitTicksB: 136_000n,
      lotsA: 10n,
      lotsB: 4n,
      nonce: 42n,
      operation: 'open',
      ratioBoundE9: 40_710_000n,
      residualCapQuoteLots: 2_000_000n,
      subaccountA: VERSUS_SUBACCOUNT_A,
      subaccountB: VERSUS_SUBACCOUNT_B,
    })

    expect(bytes.length).toBe(86)
    const view = new DataView(bytes.buffer)
    expect(Buffer.from(bytes.subarray(0, 8)).equals(expectedDisc)).toBe(true)
    expect(bytes[8]).toBe(1) // version
    expect(bytes[9]).toBe(0) // Operation::Open
    expect(view.getBigUint64(10, true)).toBe(42n)
    expect(view.getBigUint64(18, true)).toBe(482_000_000n)
    expect(bytes[26]).toBe(20)
    expect(bytes[27]).toBe(21)
    expect(view.getUint32(28, true)).toBe(0)
    expect(view.getUint32(32, true)).toBe(2)
    expect(view.getBigUint64(36, true)).toBe(10n)
    expect(view.getBigUint64(44, true)).toBe(4n)
    expect(view.getBigUint64(52, true)).toBe(5600n)
    expect(view.getBigUint64(60, true)).toBe(136_000n)
    expect(view.getBigUint64(68, true)).toBe(40_710_000n)
    expect(view.getBigUint64(76, true)).toBe(2_000_000n)
    expect(bytes[84]).toBe(1)
    expect(bytes[85]).toBe(1)
  })

  it('derives deterministic trader and receipt PDAs', async () => {
    const w = 'E3wxi1NQP5EAiypyPk2sazmXkqPogwP8e1iuSPSziSD1'
    const t20 = await traderPda(w, 20)
    const t21 = await traderPda(w, 21)
    expect(t20).not.toBe(t21)
    expect(t20.length).toBeGreaterThanOrEqual(32)

    const r1 = await receiptPda(w, 1n, DEFAULT_GUARD_PROGRAM_ID)
    const r2 = await receiptPda(w, 2n, DEFAULT_GUARD_PROGRAM_ID)
    expect(r1).not.toBe(r2)
  })

  it('parses Spread Guard PASS, FAIL, and venue error logs cleanly', () => {
    expect(
      parseGuardLogs([
        'Program log: spread-guard: PRE a=0 b=0 op=Open nonce=9',
        'Program log: spread-guard: PASS op=Open nonce=9 a_lots=10 a_quote=5540000 b_lots=4 b_quote=5472000 ratio_e9=40500000 bound_e9=40710000',
      ]),
    ).toEqual({
      errorCode: null,
      errorName: null,
      executedRatio: 0.0405,
      status: 'pass',
    })

    expect(parseGuardLogs(['Program log: spread-guard: FAIL SpreadOutOfBound (6066)'])).toEqual({
      errorCode: 6066,
      errorName: 'SpreadOutOfBound',
      executedRatio: null,
      status: 'rejected',
    })

    const venue = parseGuardLogs(['Program log: OrderIocMinimumNotMet: IOC order does not meet minimum requirements'])
    expect(venue.status).toBe('failed')
    expect(venue.errorName).toContain('OrderIocMinimumNotMet')
  })

  it('verifies guardDeployed requires executable account owned by Solana BPF Loader (0.6)', async () => {
    resetGuardDeployedCache()
    expect(
      await isGuardDeployed(DEFAULT_GUARD_PROGRAM_ID, async () => ({
        executable: true,
        owner: 'BPFLoaderUpgradeab1e11111111111111111111111',
      })),
    ).toBe(true)
    expect(await isGuardDeployed(DEFAULT_GUARD_PROGRAM_ID, async () => null)).toBe(false)
    expect(
      await isGuardDeployed(DEFAULT_GUARD_PROGRAM_ID, async () => ({
        executable: false,
        owner: 'BPFLoaderUpgradeab1e11111111111111111111111',
      })),
    ).toBe(false)
    expect(
      await isGuardDeployed(DEFAULT_GUARD_PROGRAM_ID, async () => ({
        executable: true,
        owner: '11111111111111111111111111111111',
      })),
    ).toBe(false)
  })
})
