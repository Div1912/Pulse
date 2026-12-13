import { AccountRole } from '@solana/kit'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../env', () => ({ env: { jupiterKey: 'test', solanaRpc: 'http://rpc.test' } }))

const { ataOf, transferInstructions } = await import('./transfer-build')

const FROM = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
const TO = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const REF = '11111111111111111111111111111112'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'

describe('transfer instructions', () => {
  it('sends SOL with the memo first and the reference read-only on the transfer', async () => {
    const ixs = await transferInstructions({
      from: FROM,
      memo: 'Order 7',
      mint: 'SOL',
      raw: 1_500_000_000n,
      references: [REF],
      to: TO,
    })
    // compute limit, compute price, memo, transfer
    expect(ixs).toHaveLength(4)
    expect(ixs[2]?.programAddress).toBe('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
    expect(new TextDecoder().decode(ixs[2]?.data as Uint8Array)).toBe('Order 7')
    const t = ixs[3]!
    expect(t.programAddress).toBe('11111111111111111111111111111111')
    const data = t.data as Uint8Array
    expect(data[0]).toBe(2)
    expect(new DataView(data.buffer).getBigUint64(4, true)).toBe(1_500_000_000n)
    expect(t.accounts?.[0]).toEqual({ address: FROM, role: AccountRole.WRITABLE_SIGNER })
    expect(t.accounts?.[2]).toEqual({ address: REF, role: AccountRole.READONLY })
  })

  it('sends an SPL token with transferChecked, creating the receiver account when asked', async () => {
    const token = { decimals: 6, program: TOKEN, transferFee: false, transferHook: false }
    const ixs = await transferInstructions({
      createAccount: true,
      from: FROM,
      memo: null,
      mint: USDC,
      raw: 2_000_000n,
      references: [],
      to: TO,
      token,
    })
    expect(ixs).toHaveLength(4)
    const create = ixs[2]!
    expect(create.programAddress).toBe('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
    expect(Array.from(create.data as Uint8Array)).toEqual([1])
    const t = ixs[3]!
    expect(t.programAddress).toBe(TOKEN)
    const data = t.data as Uint8Array
    expect(data[0]).toBe(12)
    expect(new DataView(data.buffer).getBigUint64(1, true)).toBe(2_000_000n)
    expect(data[9]).toBe(6)
    expect(t.accounts?.[0]?.address).toBe(await ataOf(FROM, USDC, TOKEN))
    expect(t.accounts?.[2]?.address).toBe(await ataOf(TO, USDC, TOKEN))
    expect(t.accounts?.[3]).toEqual({ address: FROM, role: AccountRole.READONLY_SIGNER })
  })

  it('skips the account creation when the receiver has one', async () => {
    const token = { decimals: 6, program: TOKEN, transferFee: false, transferHook: false }
    const ixs = await transferInstructions({
      createAccount: false,
      from: FROM,
      memo: null,
      mint: USDC,
      raw: 1n,
      references: [],
      to: TO,
      token,
    })
    expect(ixs).toHaveLength(3)
  })
})
