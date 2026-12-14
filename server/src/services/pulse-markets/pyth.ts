import { createHash } from 'node:crypto'

import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  generateKeyPairSigner,
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
} from '@solana/kit'

import { oracleCrankIx } from './client'

/** Pyth Solana Receiver and Wormhole Core Bridge program IDs (identical on Solana mainnet and devnet). */
export const PYTH_RECEIVER_PROGRAM = address('rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ')
export const WORMHOLE_PROGRAM = address('HDwcJBJXjL9FpJ7UBsYBtaDjsBUhuLCUYoz3zr8SWWaQ')
const SYSTEM_PROGRAM = address('11111111111111111111111111111111')

const DEFAULT_HERMES_URL = 'https://hermes.pyth.network'
const BPS = 10_000n
const ACCUMULATOR_MAGIC = [0x50, 0x4e, 0x41, 0x55] // "PNAU"
const KECCAK160_SIZE = 20
const VAA_HEADER_BYTES = 46
const VAA_CHUNK_BYTES = 721

const enc = getAddressEncoder()
const text = (s: string) => new TextEncoder().encode(s)
const anchorDisc = (name: string) =>
  new Uint8Array(createHash('sha256').update(`global:${name}`).digest().subarray(0, 8))

const WORMHOLE_IX = {
  closeEncodedVaa: anchorDisc('close_encoded_vaa'),
  initEncodedVaa: anchorDisc('init_encoded_vaa'),
  verifyEncodedVaaV1: anchorDisc('verify_encoded_vaa_v1'),
  writeEncodedVaa: anchorDisc('write_encoded_vaa'),
}

const PYTH_IX = {
  postUpdate: anchorDisc('post_update'),
  reclaimRent: anchorDisc('reclaim_rent'),
}

const u32le = (n: number) => {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setUint32(0, n, true)
  return b
}

const u32be = (n: number) => {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setUint32(0, n, false)
  return b
}

const u64le = (n: bigint) => {
  const b = new Uint8Array(8)
  new DataView(b.buffer).setBigUint64(0, n, true)
  return b
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0)
  const out = new Uint8Array(total)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

export interface HermesPriceEntry {
  id: string
  price?: {
    conf: string
    expo: number
    price: string
    publish_time: number
  }
}

export interface HermesResponse {
  binary?: { data?: string[]; encoding?: string }
  parsed?: HermesPriceEntry[]
}

export interface MerklePriceUpdate {
  feedId: string
  message: Uint8Array
  proof: Uint8Array[]
}

export interface AccumulatorUpdate {
  updates: MerklePriceUpdate[]
  vaa: Uint8Array
}

/** Normalizes a 32-byte Pyth feed id into lowercase `0x`-prefixed hex. */
export function normalizeFeedId(feed: string): string {
  const bare = feed.trim().replace(/^0x/i, '').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(bare)) throw new Error(`Invalid Pyth feed id: ${feed}`)
  return `0x${bare}`
}

/** Builds the Hermes v2 historical price update URL for a target Unix timestamp (seconds). */
export function hermesUrlFor(at: number, feeds: string[], baseUrl = process.env.PYTH_HERMES_URL ?? DEFAULT_HERMES_URL) {
  const base = baseUrl.replace(/\/+$/, '')
  const unique = [...new Set(feeds.map(normalizeFeedId))]
  const params = new URLSearchParams()
  for (const id of unique) params.append('ids[]', id)
  params.set('encoding', 'base64')
  params.set('parsed', 'true')
  return `${base}/v2/updates/price/${Math.floor(at)}?${params.toString()}`
}

/** Mirrors the on-chain confidence check (`conf / price <= maxConfBps / 10_000`). */
export function pythPriceConfident(price: bigint, conf: bigint, maxConfBps: number): boolean {
  return price > 0n && conf * BPS <= price * BigInt(maxConfBps)
}

/**
 * Parses a Pyth Hermes AccumulatorUpdateData (PNAU v1.0) payload into its Wormhole VAA and per-feed Merkle updates.
 */
export function parseAccumulatorUpdate(bytes: Uint8Array): AccumulatorUpdate {
  if (bytes.length < 10 || !ACCUMULATOR_MAGIC.every((b, i) => bytes[i] === b) || bytes[4] !== 1 || bytes[5] !== 0) {
    throw new Error('Invalid Pyth accumulator update header')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 6
  const trailingSize = bytes[at++]!
  at += trailingSize + 1 // trailing payload + proof type
  const vaaSize = view.getUint16(at, false)
  at += 2
  const vaa = bytes.slice(at, at + vaaSize)
  at += vaaSize
  const numUpdates = bytes[at++]!
  const updates: MerklePriceUpdate[] = []
  for (let i = 0; i < numUpdates; i++) {
    const messageSize = view.getUint16(at, false)
    at += 2
    const message = bytes.slice(at, at + messageSize)
    at += messageSize
    if (message.length < 33 || message[0] !== 0) throw new Error('Expected Pyth price feed message variant 0')
    const feedId = `0x${Buffer.from(message.subarray(1, 33)).toString('hex')}`
    const numProofs = bytes[at++]!
    const proof: Uint8Array[] = []
    for (let j = 0; j < numProofs; j++) {
      proof.push(bytes.slice(at, at + KECCAK160_SIZE))
      at += KECCAK160_SIZE
    }
    updates.push({ feedId, message, proof })
  }
  if (at !== bytes.length) throw new Error('Unexpected trailing bytes in Pyth accumulator update')
  return { updates, vaa }
}

/**
 * Fetches base64-encoded Wormhole VAAs from Pyth Hermes at exact timestamp `at`, and pre-checks staleness and
 * confidence against the program's on-chain config before spending SOL posting them.
 */
export async function fetchPythUpdates(
  at: number,
  feeds: string[],
  opts: {
    apiKey?: string | null
    baseUrl?: string
    fetchImpl?: typeof fetch
    maxConfBps?: number
    maxStalenessSecs?: number
  } = {},
): Promise<string[]> {
  const url = hermesUrlFor(at, feeds, opts.baseUrl)
  const apiKey = opts.apiKey ?? process.env.PYTH_API_KEY ?? null
  const headers: Record<string, string> = { accept: 'application/json' }
  if (apiKey) headers.authorization = `Bearer ${apiKey}`

  const doFetch = opts.fetchImpl ?? fetch
  const response = await doFetch(url, { headers, signal: AbortSignal.timeout(15_000) })
  if (!response.ok) {
    const hint = response.status === 401 ? ' (set PYTH_API_KEY or a custom PYTH_HERMES_URL in server/.env)' : ''
    throw new Error(`Pyth Hermes answered ${response.status}${hint}`)
  }

  const json = (await response.json()) as HermesResponse
  const vaas = json.binary?.data ?? []
  if (vaas.length === 0) throw new Error(`Pyth Hermes returned no price updates for timestamp ${at}`)

  if (json.parsed && (opts.maxStalenessSecs !== undefined || opts.maxConfBps !== undefined)) {
    const byId = new Map(json.parsed.map((p) => [normalizeFeedId(p.id), p.price]))
    for (const feed of feeds) {
      const id = normalizeFeedId(feed)
      const p = byId.get(id)
      if (!p) throw new Error(`Pyth Hermes omitted feed ${id}`)
      if (opts.maxStalenessSecs !== undefined && Math.abs(p.publish_time - at) > opts.maxStalenessSecs) {
        throw new Error(`Pyth price for ${id} at ${p.publish_time} is outside ±${opts.maxStalenessSecs}s of ${at}`)
      }
      if (opts.maxConfBps !== undefined && !pythPriceConfident(BigInt(p.price), BigInt(p.conf), opts.maxConfBps)) {
        throw new Error(`Pyth price for ${id} failed confidence check (${p.conf} / ${p.price})`)
      }
    }
  }

  return vaas
}

const meta = (pubkey: Address, role: AccountRole) => ({ address: pubkey, role })

export function createAccountIx(
  payer: Address,
  newAccount: Address,
  lamports: bigint,
  space: number,
  owner: Address,
): Instruction {
  return {
    accounts: [meta(payer, AccountRole.WRITABLE_SIGNER), meta(newAccount, AccountRole.WRITABLE_SIGNER)],
    data: concatBytes([u32le(0), u64le(lamports), u64le(BigInt(space)), new Uint8Array(enc.encode(owner))]),
    programAddress: SYSTEM_PROGRAM,
  }
}

export function initEncodedVaaIx(writeAuthority: Address, encodedVaa: Address): Instruction {
  return {
    accounts: [meta(writeAuthority, AccountRole.READONLY_SIGNER), meta(encodedVaa, AccountRole.WRITABLE)],
    data: WORMHOLE_IX.initEncodedVaa,
    programAddress: WORMHOLE_PROGRAM,
  }
}

export function writeEncodedVaaIx(
  writeAuthority: Address,
  draftVaa: Address,
  index: number,
  chunk: Uint8Array,
): Instruction {
  return {
    accounts: [meta(writeAuthority, AccountRole.READONLY_SIGNER), meta(draftVaa, AccountRole.WRITABLE)],
    data: concatBytes([WORMHOLE_IX.writeEncodedVaa, u32le(index), u32le(chunk.length), chunk]),
    programAddress: WORMHOLE_PROGRAM,
  }
}

export async function verifyEncodedVaaIx(
  writeAuthority: Address,
  draftVaa: Address,
  guardianSetIndex: number,
): Promise<Instruction> {
  const [guardianSet] = await getProgramDerivedAddress({
    programAddress: WORMHOLE_PROGRAM,
    seeds: [text('GuardianSet'), u32be(guardianSetIndex)],
  })
  return {
    accounts: [
      meta(writeAuthority, AccountRole.READONLY_SIGNER),
      meta(draftVaa, AccountRole.WRITABLE),
      meta(guardianSet, AccountRole.READONLY),
    ],
    data: WORMHOLE_IX.verifyEncodedVaaV1,
    programAddress: WORMHOLE_PROGRAM,
  }
}

export function closeEncodedVaaIx(writeAuthority: Address, encodedVaa: Address): Instruction {
  return {
    accounts: [meta(writeAuthority, AccountRole.WRITABLE_SIGNER), meta(encodedVaa, AccountRole.WRITABLE)],
    data: WORMHOLE_IX.closeEncodedVaa,
    programAddress: WORMHOLE_PROGRAM,
  }
}

export async function postPriceUpdateIx(input: {
  encodedVaa: Address
  payer: Address
  priceUpdateAccount: Address
  treasuryId: number
  update: MerklePriceUpdate
}): Promise<Instruction> {
  const [[config], [treasury]] = await Promise.all([
    getProgramDerivedAddress({ programAddress: PYTH_RECEIVER_PROGRAM, seeds: [text('config')] }),
    getProgramDerivedAddress({
      programAddress: PYTH_RECEIVER_PROGRAM,
      seeds: [text('treasury'), new Uint8Array([input.treasuryId & 0xff])],
    }),
  ])
  const data = concatBytes([
    PYTH_IX.postUpdate,
    u32le(input.update.message.length),
    input.update.message,
    u32le(input.update.proof.length),
    ...input.update.proof,
    new Uint8Array([input.treasuryId & 0xff]),
  ])
  return {
    accounts: [
      meta(input.payer, AccountRole.WRITABLE_SIGNER),
      meta(input.encodedVaa, AccountRole.READONLY),
      meta(config, AccountRole.READONLY),
      meta(treasury, AccountRole.WRITABLE),
      meta(input.priceUpdateAccount, AccountRole.WRITABLE_SIGNER),
      meta(SYSTEM_PROGRAM, AccountRole.READONLY),
      meta(input.payer, AccountRole.READONLY_SIGNER),
    ],
    data,
    programAddress: PYTH_RECEIVER_PROGRAM,
  }
}

export function reclaimPriceUpdateRentIx(payer: Address, priceUpdateAccount: Address): Instruction {
  return {
    accounts: [meta(payer, AccountRole.WRITABLE_SIGNER), meta(priceUpdateAccount, AccountRole.WRITABLE)],
    data: PYTH_IX.reclaimRent,
    programAddress: PYTH_RECEIVER_PROGRAM,
  }
}

type Rpc = ReturnType<typeof createSolanaRpc>

async function sendAndConfirm(
  rpc: Rpc,
  payer: KeyPairSigner,
  instructions: Instruction[],
  extraSigners: KeyPairSigner[] = [],
) {
  const { value: latest } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  // Attach KeyPairSigner instances directly so signTransactionMessageWithSigners signs with every required signer.
  const signersByAddr = new Map<string, KeyPairSigner>([
    [payer.address, payer],
    ...extraSigners.map((s) => [s.address, s] as const),
  ])
  const withSigners = instructions.map((ix) => ({
    ...ix,
    accounts: ix.accounts?.map((a) => {
      const s = signersByAddr.get(a.address)
      return s && (a.role === AccountRole.READONLY_SIGNER || a.role === AccountRole.WRITABLE_SIGNER)
        ? { ...a, signer: s }
        : a
    }),
  }))
  const tx = await signTransactionMessageWithSigners(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(payer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
      (m) => appendTransactionMessageInstructions(withSigners as Instruction[], m),
    ),
  )
  const signature = getSignatureFromTransaction(tx)
  await rpc
    .sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: 'base64', preflightCommitment: 'confirmed' })
    .send()
  for (let i = 0; i < 30; i++) {
    const { value } = await rpc.getSignatureStatuses([signature]).send()
    const st = value[0]
    if (st?.err) throw new Error(`Transaction ${signature} failed: ${JSON.stringify(st.err)}`)
    if (st?.confirmationStatus === 'confirmed' || st?.confirmationStatus === 'finalized') return signature
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error(`Timed out confirming transaction ${signature}`)
}

/**
 * Posts fully-verified Pyth `PriceUpdateV2` accounts for `feeds` at `at`, runs `snapshot_start` or `resolve_oracle`
 * against them, and closes every temporary Wormhole / Pyth account in `finally` to recover rent SOL.
 */
export async function executePythCrank(input: {
  at: number
  feeds: string[]
  marketId: bigint
  maxConfBps: number
  maxStalenessSecs: number
  rpcUrl: string
  secret: Uint8Array
  step: 'snapshot' | 'resolve'
}): Promise<string> {
  const vaasBase64 = await fetchPythUpdates(input.at, input.feeds, {
    maxConfBps: input.maxConfBps,
    maxStalenessSecs: input.maxStalenessSecs,
  })
  const rpc = createSolanaRpc(input.rpcUrl)
  const payer = await createKeyPairSignerFromBytes(input.secret)
  const encodedVaas: Address[] = []
  const priceAccounts = new Map<string, Address>()
  const createdPriceUpdates: Address[] = []

  try {
    const treasuryId = Math.floor(Math.random() * 256)
    for (const vaaB64 of vaasBase64) {
      const parsed = parseAccumulatorUpdate(new Uint8Array(Buffer.from(vaaB64, 'base64')))
      const vaa = parsed.vaa
      if (vaa.length < 6) throw new Error('Wormhole VAA too short')
      const guardianSetIndex = new DataView(vaa.buffer, vaa.byteOffset, vaa.byteLength).getUint32(1, false)
      const encodedVaaSigner = await generateKeyPairSigner()
      const space = vaa.length + VAA_HEADER_BYTES
      const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(space)).send()

      // TX 1: create EncodedVaa + init + first chunk (up to 721 bytes).
      const firstChunk = vaa.subarray(0, VAA_CHUNK_BYTES)
      await sendAndConfirm(
        rpc,
        payer,
        [
          createAccountIx(payer.address, encodedVaaSigner.address, rent, space, WORMHOLE_PROGRAM),
          initEncodedVaaIx(payer.address, encodedVaaSigner.address),
          writeEncodedVaaIx(payer.address, encodedVaaSigner.address, 0, firstChunk),
        ],
        [encodedVaaSigner],
      )
      encodedVaas.push(encodedVaaSigner.address)

      // Remaining chunks + full Wormhole guardian verification.
      for (let offset = VAA_CHUNK_BYTES; offset < vaa.length; offset += VAA_CHUNK_BYTES) {
        const chunk = vaa.subarray(offset, offset + VAA_CHUNK_BYTES)
        const isLast = offset + VAA_CHUNK_BYTES >= vaa.length
        const ixs: Instruction[] = [writeEncodedVaaIx(payer.address, encodedVaaSigner.address, offset, chunk)]
        if (isLast) ixs.push(await verifyEncodedVaaIx(payer.address, encodedVaaSigner.address, guardianSetIndex))
        await sendAndConfirm(rpc, payer, ixs)
      }
      if (vaa.length <= VAA_CHUNK_BYTES) {
        await sendAndConfirm(rpc, payer, [
          await verifyEncodedVaaIx(payer.address, encodedVaaSigner.address, guardianSetIndex),
        ])
      }

      // Post each needed feed's fully-verified PriceUpdateV2 account.
      const needed = new Set(input.feeds.map(normalizeFeedId))
      for (const update of parsed.updates) {
        if (!needed.has(update.feedId)) continue
        const priceUpdateSigner = await generateKeyPairSigner()
        await sendAndConfirm(
          rpc,
          payer,
          [
            await postPriceUpdateIx({
              encodedVaa: encodedVaaSigner.address,
              payer: payer.address,
              priceUpdateAccount: priceUpdateSigner.address,
              treasuryId,
              update,
            }),
          ],
          [priceUpdateSigner],
        )
        priceAccounts.set(update.feedId, priceUpdateSigner.address)
        createdPriceUpdates.push(priceUpdateSigner.address)
      }
    }

    const orderedAccounts = input.feeds.map((f) => {
      const id = normalizeFeedId(f)
      const acc = priceAccounts.get(id)
      if (!acc) throw new Error(`Missing posted PriceUpdateV2 account for feed ${id}`)
      return acc
    })

    const settleIx = await oracleCrankIx(input.step, input.marketId, orderedAccounts)
    return await sendAndConfirm(rpc, payer, [settleIx])
  } finally {
    const cleanup: Instruction[] = [
      ...createdPriceUpdates.map((acc) => reclaimPriceUpdateRentIx(payer.address, acc)),
      ...encodedVaas.map((acc) => closeEncodedVaaIx(payer.address, acc)),
    ]
    if (cleanup.length > 0) {
      await sendAndConfirm(rpc, payer, cleanup).catch((err) =>
        console.error('pulse crank: rent cleanup failed', err instanceof Error ? err.message : err),
      )
    }
  }
}
