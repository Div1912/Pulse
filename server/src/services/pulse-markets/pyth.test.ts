import { address } from '@solana/kit'
import { describe, expect, it, vi } from 'vitest'

import {
  closeEncodedVaaIx,
  createAccountIx,
  fetchPythUpdates,
  hermesUrlFor,
  initEncodedVaaIx,
  normalizeFeedId,
  parseAccumulatorUpdate,
  postPriceUpdateIx,
  PYTH_RECEIVER_PROGRAM,
  pythPriceConfident,
  reclaimPriceUpdateRentIx,
  verifyEncodedVaaIx,
  WORMHOLE_PROGRAM,
  writeEncodedVaaIx,
} from './pyth'

const FEED_A = 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d'
const FEED_B = '72b021217ca3fe68922a19aaf990109cb9d84e9ad004b4d2025ad6f529314419'

function buildSampleAccumulator(vaa: Uint8Array, feedHex: string, proofCount = 2): Uint8Array {
  const msg = new Uint8Array(1 + 32 + 8)
  msg[0] = 0 // price feed variant
  msg.set(Buffer.from(feedHex, 'hex'), 1)
  const out: number[] = [
    0x50,
    0x4e,
    0x41,
    0x55, // PNAU
    1,
    0, // major 1, minor 0
    0, // trailing payload size
    0, // proof type
    (vaa.length >> 8) & 0xff,
    vaa.length & 0xff,
    ...vaa,
    1, // 1 update
    (msg.length >> 8) & 0xff,
    msg.length & 0xff,
    ...msg,
    proofCount,
  ]
  for (let i = 0; i < proofCount; i++) out.push(...new Array(20).fill(i + 1))
  return new Uint8Array(out)
}

describe('Pyth helpers', () => {
  it('normalizes 32-byte feed ids to lowercase 0x-prefixed hex', () => {
    expect(normalizeFeedId(FEED_A)).toBe(`0x${FEED_A}`)
    expect(normalizeFeedId(`0X${FEED_A.toUpperCase()}`)).toBe(`0x${FEED_A}`)
    expect(() => normalizeFeedId('1234')).toThrow()
    expect(() => normalizeFeedId('z'.repeat(64))).toThrow()
  })

  it('builds a Hermes v2 historical URL with deduplicated feed ids', () => {
    const url = new URL(hermesUrlFor(1_800_000_000, [FEED_A, `0x${FEED_A}`, FEED_B], 'https://hermes.example/'))
    expect(url.origin).toBe('https://hermes.example')
    expect(url.pathname).toBe('/v2/updates/price/1800000000')
    expect(url.searchParams.getAll('ids[]')).toEqual([`0x${FEED_A}`, `0x${FEED_B}`])
    expect(url.searchParams.get('encoding')).toBe('base64')
    expect(url.searchParams.get('parsed')).toBe('true')
  })

  it('matches on-chain confidence bounds', () => {
    expect(pythPriceConfident(10_000n, 100n, 100)).toBe(true)
    expect(pythPriceConfident(10_000n, 101n, 100)).toBe(false)
    expect(pythPriceConfident(0n, 0n, 100)).toBe(false)
  })

  it('parses a PNAU v1.0 accumulator update into VAA and Merkle price updates', () => {
    const vaa = new Uint8Array([1, 0, 0, 0, 4, 13, 9, 9, 9])
    const parsed = parseAccumulatorUpdate(buildSampleAccumulator(vaa, FEED_A, 2))
    expect([...parsed.vaa]).toEqual([...vaa])
    expect(parsed.updates).toHaveLength(1)
    expect(parsed.updates[0]?.feedId).toBe(`0x${FEED_A}`)
    expect(parsed.updates[0]?.proof).toHaveLength(2)
    expect(() => parseAccumulatorUpdate(new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0, 0, 0]))).toThrow()
  })

  it('builds Wormhole and Pyth Receiver instructions with exact accounts and sizes', async () => {
    const payer = address('7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU')
    const vaaAcc = address('ABuQmLKQRWCfiKDv9GscmsStExZcb7BgiiXoGPf8SYeC')
    const priceAcc = address('HWTotHsAFZwGHDJmi298tuJxFUYbRomVXNfnhKHBFz9c')

    const createIx = createAccountIx(payer, vaaAcc, 1000n, 500, WORMHOLE_PROGRAM)
    expect(createIx.data?.length).toBe(4 + 8 + 8 + 32)

    const initIx = initEncodedVaaIx(payer, vaaAcc)
    expect(initIx.programAddress).toBe(WORMHOLE_PROGRAM)
    expect(initIx.accounts).toHaveLength(2)

    const writeIx = writeEncodedVaaIx(payer, vaaAcc, 721, new Uint8Array([1, 2, 3]))
    expect(writeIx.data?.length).toBe(8 + 4 + 4 + 3)

    const verifyIx = await verifyEncodedVaaIx(payer, vaaAcc, 4)
    expect(verifyIx.programAddress).toBe(WORMHOLE_PROGRAM)
    expect(verifyIx.accounts).toHaveLength(3)

    const parsed = parseAccumulatorUpdate(buildSampleAccumulator(new Uint8Array([1, 0, 0, 0, 4, 1]), FEED_A, 2))
    const postIx = await postPriceUpdateIx({
      encodedVaa: vaaAcc,
      payer,
      priceUpdateAccount: priceAcc,
      treasuryId: 0,
      update: parsed.updates[0]!,
    })
    expect(postIx.programAddress).toBe(PYTH_RECEIVER_PROGRAM)
    expect(postIx.accounts).toHaveLength(7)
    expect(postIx.data?.length).toBe(8 + 4 + parsed.updates[0]!.message.length + 4 + 40 + 1)

    expect(reclaimPriceUpdateRentIx(payer, priceAcc).accounts).toHaveLength(2)
    expect(closeEncodedVaaIx(payer, vaaAcc).accounts).toHaveLength(2)
  })

  it('fetches VAAs with Bearer auth and pre-checks staleness and confidence', async () => {
    const mockFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            binary: { data: ['AQIDBA=='], encoding: 'base64' },
            parsed: [
              { id: FEED_A, price: { conf: '50', expo: -8, price: '25000000000', publish_time: 1_800_000_005 } },
              { id: FEED_B, price: { conf: '10', expo: -8, price: '200000', publish_time: 1_800_000_000 } },
            ],
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch

    const vaas = await fetchPythUpdates(1_800_000_000, [FEED_A, FEED_B], {
      apiKey: 'secret-token',
      baseUrl: 'https://hermes.example',
      fetchImpl: mockFetch,
      maxConfBps: 100,
      maxStalenessSecs: 30,
    })
    expect(vaas).toEqual(['AQIDBA=='])
    const callInit = (mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[1] as {
      headers: Record<string, string>
    }
    expect(callInit.headers.authorization).toBe('Bearer secret-token')
  })

  it('rejects stale prices, wide confidence intervals, and 401 responses before posting on-chain', async () => {
    const staleFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            binary: { data: ['AQIDBA=='] },
            parsed: [{ id: FEED_A, price: { conf: '5', expo: -8, price: '10000', publish_time: 1_800_000_100 } }],
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch
    await expect(
      fetchPythUpdates(1_800_000_000, [FEED_A], { fetchImpl: staleFetch, maxStalenessSecs: 30 }),
    ).rejects.toThrow(/outside ±30s/)

    const wideConfFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            binary: { data: ['AQIDBA=='] },
            parsed: [{ id: FEED_A, price: { conf: '200', expo: -8, price: '10000', publish_time: 1_800_000_000 } }],
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch
    await expect(
      fetchPythUpdates(1_800_000_000, [FEED_A], { fetchImpl: wideConfFetch, maxConfBps: 100 }),
    ).rejects.toThrow(/confidence/)

    const unauthFetch = vi.fn(async () => new Response('unauthorized', { status: 401 })) as unknown as typeof fetch
    await expect(fetchPythUpdates(1_800_000_000, [FEED_A], { fetchImpl: unauthFetch })).rejects.toThrow(/PYTH_API_KEY/)
  })
})
