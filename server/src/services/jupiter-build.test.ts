import { describe, expect, it, vi } from 'vitest'

vi.mock('../env', () => ({ env: { jupiterKey: 'test', solanaRpc: 'http://rpc.test' } }))

import { computeLimitIx, priorityLamports, unitPriceOf } from './jupiter-build'

const b64 = (bytes: number[]) => Buffer.from(bytes).toString('base64')

describe('fast sell helpers', () => {
  it('reads the compute-unit price from Jupiter', () => {
    // SetComputeUnitPrice = 3, then u64 LE 250_000 micro-lamports
    const data = [3, 0x90, 0xd0, 0x03, 0, 0, 0, 0, 0]
    expect(
      unitPriceOf({
        computeBudgetInstructions: [
          { accounts: [], data: b64(data), programId: 'ComputeBudget111111111111111111111111111111' },
        ],
      }),
    ).toBe(250_000n)
    expect(unitPriceOf({ computeUnitPrice: '1234' })).toBe(1234n)
    expect(unitPriceOf({})).toBeNull()
  })

  it('builds SetComputeUnitLimit and prices the fee', () => {
    expect([...computeLimitIx(300_000).data!]).toEqual([2, 0xe0, 0x93, 0x04, 0x00])
    expect(priorityLamports(250_000n, 300_000)).toBe(75_000n)
    expect(priorityLamports(1n, 1)).toBe(1n)
  })
})

describe('buildFastSell', () => {
  it('assembles a signable v0 transaction with the simulated compute limit and the priority fee', async () => {
    const { buildFastSell } = await import('./jupiter-build')
    const { getCompiledTransactionMessageDecoder, getTransactionDecoder, getBase64Encoder } =
      await import('@solana/kit')
    const taker = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
    const priceIx = {
      accounts: [],
      data: b64([3, 0x90, 0xd0, 0x03, 0, 0, 0, 0, 0]),
      programId: 'ComputeBudget111111111111111111111111111111',
    }
    const swapIx = {
      accounts: [
        { isSigner: true, isWritable: true, pubkey: taker },
        { isSigner: false, isWritable: false, pubkey: 'So11111111111111111111111111111111111111112' },
      ],
      data: b64([1, 2, 3]),
      programId: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
    }
    const build = {
      addressesByLookupTableAddress: {},
      blockhashWithMetadata: { blockhash: new Array(32).fill(7), lastValidBlockHeight: 100 },
      computeBudgetInstructions: [priceIx],
      inAmount: '1000',
      outAmount: '2500000',
      swapInstruction: swapIx,
    }
    const calls: string[] = []
    globalThis.fetch = (async (url: string) => {
      calls.push(String(url))
      const body = String(url).includes('/build') ? build : { result: { value: { err: null, unitsConsumed: 100_000 } } }
      return { json: async () => body, ok: true, status: 200 }
    }) as unknown as typeof fetch

    const sell = await buildFastSell({ amount: '1000', inputMint: 'MINT', outputMint: 'OUT', taker })
    expect(calls[0]).toContain('computeUnitPricePercentile=veryHigh')
    expect(sell.outAmount).toBe('2500000')
    expect(sell.priorityLamports).toBe(30_000n) // 250_000 µL × 120_000 units

    const tx = getTransactionDecoder().decode(getBase64Encoder().encode(sell.transaction))
    const msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
    expect(msg.staticAccounts[0]).toBe(taker) // the seller pays the fee
    const limit = (msg as unknown as { instructions: { data?: Uint8Array }[] }).instructions[0]!
    expect([...limit.data!]).toEqual([2, 0xc0, 0xd4, 0x01, 0x00]) // 120_000 units
  })
})
