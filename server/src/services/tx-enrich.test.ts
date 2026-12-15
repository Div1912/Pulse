import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.COINGECKO_API_KEY ||= 'test-cg-key'
  process.env.JWT_SECRET ||= 'test-jwt-secret-1234567890'
})

import { decodeParsedTx } from './tx-enrich'

const WALLET = 'Wallet1111111111111111111111111111111111111'
const SENDER = 'Sender9999999999999999999999999999999999999'

describe('decodeParsedTx', () => {
  it('decodes incoming SOL transfer with exact fee and counterparty', () => {
    const out = decodeParsedTx(
      WALLET,
      'sig-sol-in',
      {
        meta: {
          err: null,
          fee: 5000,
          postBalances: [1_000_000_000 - 250_000_000 - 5000, 500_000_000 + 250_000_000],
          preBalances: [1_000_000_000, 500_000_000],
        },
        transaction: {
          message: {
            accountKeys: [{ pubkey: SENDER }, { pubkey: WALLET }],
            instructions: [
              {
                parsed: { info: { destination: WALLET, lamports: 250_000_000, source: SENDER }, type: 'transfer' },
                program: 'system',
                programId: '11111111111111111111111111111111',
              },
            ],
          },
        },
      },
      200,
    )
    expect(out.ok).toBe(true)
    expect(out.kind).toBe('received')
    expect(out.incoming).toBe(true)
    expect(out.title).toBe('Received 0.25 SOL')
    expect(out.tokenAmount).toBe('+0.25 SOL')
    expect(out.usd).toBeCloseTo(50, 2)
    expect(out.feeSol).toBeCloseTo(0.000005, 8)
    expect(out.feeUsd).toBeCloseTo(0.001, 6)
    expect(out.subtitle).toContain('From Send')
  })

  it('decodes incoming USDC SPL token transfer', () => {
    const out = decodeParsedTx(
      WALLET,
      'sig-usdc-in',
      {
        meta: {
          err: null,
          fee: 10000,
          postBalances: [100_000_000, 50_000_000],
          postTokenBalances: [
            {
              mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
              owner: WALLET,
              uiTokenAmount: { uiAmount: 25, uiAmountString: '25' },
            },
          ],
          preBalances: [100_010_000, 50_000_000],
          preTokenBalances: [
            {
              mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
              owner: WALLET,
              uiTokenAmount: { uiAmount: 10, uiAmountString: '10' },
            },
          ],
        },
        transaction: {
          message: {
            accountKeys: [{ pubkey: SENDER }, { pubkey: WALLET }],
            instructions: [],
          },
        },
      },
      180,
    )
    expect(out.kind).toBe('received')
    expect(out.title).toBe('Received 15 USDC')
    expect(out.usd).toBe(15)
    expect(out.feeSol).toBeCloseTo(0.00001, 8)
  })

  it('decodes failed transactions with fee preserved', () => {
    const out = decodeParsedTx(
      WALLET,
      'sig-fail',
      {
        meta: { err: { InstructionError: [0, 'Custom'] }, fee: 5000 },
        transaction: { message: { accountKeys: [{ pubkey: WALLET }], instructions: [] } },
      },
      150,
    )
    expect(out.ok).toBe(false)
    expect(out.title).toBe('Failed transaction')
    expect(out.feeSol).toBeCloseTo(0.000005, 8)
  })
})
