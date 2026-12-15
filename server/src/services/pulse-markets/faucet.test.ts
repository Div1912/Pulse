import { address } from '@solana/kit'
import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.COINGECKO_API_KEY ??= 'test-key'
  process.env.JWT_SECRET ??= 'test-secret-must-be-long-enough-for-hs256'
})

import { niceTargetPrice } from './auto-markets'
import { createAtaIdempotentIx, mintToIx, systemTransferIx } from './faucet'

describe('pulse-markets faucet & auto-markets', () => {
  const from = address('E3wxi1NQP5EAiypyPk2sazmXkqPogwP8e1iuSPSziSD1')
  const to = address('11111111111111111111111111111111')
  const mint = address('A1fyW4WXcks5wNfmz88onJXTJqTEF7Tqmkg1noenfJGk')

  it('encodes SystemTransfer, CreateATAIdempotent, and MintTo instructions accurately', () => {
    const xfer = systemTransferIx(from, to, 50_000_000n)
    expect(xfer.data?.length).toBe(12)
    const xView = new DataView((xfer.data as Uint8Array).buffer)
    expect(xView.getUint32(0, true)).toBe(2)
    expect(xView.getBigUint64(4, true)).toBe(50_000_000n)

    const ata = createAtaIdempotentIx(from, to, to, mint)
    expect(Array.from(ata.data as Uint8Array)).toEqual([1])
    expect(ata.accounts?.length).toBe(6)

    const mIx = mintToIx(mint, to, from, 100_000_000n)
    expect(mIx.data?.length).toBe(9)
    expect((mIx.data as Uint8Array)[0]).toBe(7)
    expect(new DataView((mIx.data as Uint8Array).buffer).getBigUint64(1, true)).toBe(100_000_000n)
  })

  it('rounds live target prices cleanly above spot', () => {
    const sol = niceTargetPrice(55.26)
    expect(sol.label).toBe('$56.00')
    expect(sol.targetPrice).toBe(5600n)
    expect(sol.targetExpo).toBe(-2)

    const btc = niceTargetPrice(44_300)
    expect(btc.label).toBe('$44,600')
    expect(btc.targetPrice).toBe(44_600n)
    expect(btc.targetExpo).toBe(0)
  })
})
