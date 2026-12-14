import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  blockhash,
  compileTransaction,
  createTransactionMessage,
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getTransactionDecoder,
  getProgramDerivedAddress,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from '@solana/kit'

import { env } from '../env'
import { computeLimitIx } from './jupiter-build'

/**
 * Builds a plain transfer for the sender's wallet to sign: SOL, or an SPL token (creating the receiver's token account
 * when it does not exist). Solana Pay references go on the transfer as read-only keys and a memo goes first, as the
 * Solana Pay spec says. Pulse never signs it.
 */
export const SOL = 'SOL'
const SYSTEM = '11111111111111111111111111111111'
const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PNiK5bSQnHo2gbs'
const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
const COMPUTE_BUDGET = 'ComputeBudget111111111111111111111111111111'
const UNITS = 80_000
const UNIT_PRICE = 20_000n // micro-lamports per unit
export const BASE_FEE_LAMPORTS = 5_000n
export const PRIORITY_LAMPORTS = (UNIT_PRICE * BigInt(UNITS) + 999_999n) / 1_000_000n
/** Least a wallet (a system account with no data) may hold: Solana refuses a transaction that leaves less, except zero. */
export const RENT_EXEMPT_MIN_LAMPORTS = 890_880n
/** A token account costs this much rent to create (165 bytes; Token-2022 accounts can cost a little more). */
export const ATA_RENT_LAMPORTS = 2_039_280n

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const response = await fetch(env.solanaRpc, {
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`RPC ${response.status}`)
  const json = (await response.json()) as { error?: { data?: { logs?: string[] }; message?: string }; result?: T }
  if (json.error) {
    // A failed simulation says why only in its logs; keep them so the server log and the caller can show the reason.
    const logs = json.error.data?.logs?.slice(-4).join(' | ')
    throw new Error(`${json.error.message ?? 'RPC error'}${logs ? ` (${logs})` : ''}`)
  }
  return json.result as T
}

export interface MintInfo {
  decimals: number
  program: string
  /** Token-2022 extensions Pulse cares about. */
  transferHook: boolean
  transferFee: boolean
}

export async function mintInfo(mint: string): Promise<MintInfo | null> {
  const result = await rpc<{
    value: {
      owner: string
      data: { parsed?: { info?: { decimals?: number; extensions?: { extension?: string }[] } } }
    } | null
  }>('getAccountInfo', [mint, { encoding: 'jsonParsed' }])
  const value = result.value
  const decimals = value?.data.parsed?.info?.decimals
  if (!value || typeof decimals !== 'number' || (value.owner !== TOKEN && value.owner !== TOKEN_2022)) return null
  const ext = (value.data.parsed?.info?.extensions ?? []).map((e) => e.extension)
  return {
    decimals,
    program: value.owner,
    transferFee: ext.includes('transferFeeConfig'),
    transferHook: ext.includes('transferHook'),
  }
}

export async function accountExists(addr: string): Promise<boolean> {
  const result = await rpc<{ value: unknown }>('getAccountInfo', [
    addr,
    { encoding: 'base64', dataSlice: { length: 0, offset: 0 } },
  ])
  return result.value !== null
}

export async function ataOf(owner: string, mint: string, program: string): Promise<Address> {
  const enc = getAddressEncoder()
  const [pda] = await getProgramDerivedAddress({
    programAddress: address(ATA),
    seeds: [enc.encode(address(owner)), enc.encode(address(program)), enc.encode(address(mint))],
  })
  return pda
}

function u64(n: bigint) {
  const b = new Uint8Array(8)
  new DataView(b.buffer).setBigUint64(0, n, true)
  return b
}

function unitPriceIx(): Instruction {
  const data = new Uint8Array(9)
  data[0] = 3
  data.set(u64(UNIT_PRICE), 1)
  return { accounts: [], data, programAddress: address(COMPUTE_BUDGET) }
}

const refs = (references: string[]) => references.map((r) => ({ address: address(r), role: AccountRole.READONLY }))

export interface TransferArgs {
  from: string
  to: string
  /** `SOL`, or an SPL mint. */
  mint: string
  raw: bigint
  references: string[]
  memo: string | null
  /** For SPL tokens: from `mintInfo`. */
  token?: MintInfo
  /** For SPL tokens: whether the receiver's token account must be created. */
  createAccount?: boolean
}

/** The instructions of a transfer, in order. Exported for tests. */
export async function transferInstructions(args: TransferArgs): Promise<Instruction[]> {
  const out: Instruction[] = [computeLimitIx(UNITS), unitPriceIx()]
  if (args.memo) {
    out.push({ accounts: [], data: new TextEncoder().encode(args.memo), programAddress: address(MEMO) })
  }
  if (args.mint === SOL) {
    const data = new Uint8Array(12)
    data[0] = 2
    data.set(u64(args.raw), 4)
    out.push({
      accounts: [
        { address: address(args.from), role: AccountRole.WRITABLE_SIGNER },
        { address: address(args.to), role: AccountRole.WRITABLE },
        ...refs(args.references),
      ],
      data,
      programAddress: address(SYSTEM),
    })
    return out
  }
  const token = args.token
  if (!token) throw new Error('mint info missing')
  const source = await ataOf(args.from, args.mint, token.program)
  const dest = await ataOf(args.to, args.mint, token.program)
  if (args.createAccount) {
    out.push({
      accounts: [
        { address: address(args.from), role: AccountRole.WRITABLE_SIGNER },
        { address: dest, role: AccountRole.WRITABLE },
        { address: address(args.to), role: AccountRole.READONLY },
        { address: address(args.mint), role: AccountRole.READONLY },
        { address: address(SYSTEM), role: AccountRole.READONLY },
        { address: address(token.program), role: AccountRole.READONLY },
      ],
      data: new Uint8Array([1]),
      programAddress: address(ATA),
    })
  }
  const data = new Uint8Array(10)
  data[0] = 12
  data.set(u64(args.raw), 1)
  data[9] = token.decimals
  out.push({
    accounts: [
      { address: source, role: AccountRole.WRITABLE },
      { address: address(args.mint), role: AccountRole.READONLY },
      { address: dest, role: AccountRole.WRITABLE },
      { address: address(args.from), role: AccountRole.READONLY_SIGNER },
      ...refs(args.references),
    ],
    data,
    programAddress: address(token.program),
  })
  return out
}

/** The unsigned transaction as base64, ready for the wallet. */
export async function buildTransfer(args: TransferArgs): Promise<string> {
  return compileForWallet(args.from, await transferInstructions(args))
}

/** Wraps instructions in an unsigned v0 transaction paid by `feePayer`, as base64 for the wallet to sign. */
export async function compileForWallet(feePayer: string, instructions: readonly Instruction[]): Promise<string> {
  const latest = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>('getLatestBlockhash', [
    { commitment: 'confirmed' },
  ])
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(address(feePayer), m),
    (m) =>
      setTransactionMessageLifetimeUsingBlockhash(
        {
          blockhash: blockhash(latest.value.blockhash),
          lastValidBlockHeight: BigInt(latest.value.lastValidBlockHeight),
        },
        m,
      ),
    (m) => appendTransactionMessageInstructions(instructions, m),
  )
  return getBase64EncodedWireTransaction(compileTransaction(message))
}

/** Sends a signed transaction through the RPC. Returns its signature. */
export const sendSigned = (signedBase64: string) =>
  rpc<string>('sendTransaction', [
    signedBase64,
    { encoding: 'base64', maxRetries: 3, preflightCommitment: 'confirmed' },
  ])

/** Recent signatures for a wallet, newest first (for the history screen). */
export const recentSignatures = (wallet: string, limit = 20) =>
  rpc<{ blockTime: number | null; err: unknown; memo: string | null; signature: string }[]>('getSignaturesForAddress', [
    wallet,
    { limit },
  ])

/** Signers a transaction still needs, in order (the fee payer first). */
export function requiredSigners(base64: string): string[] {
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(base64))
  return Object.keys(tx.signatures)
}

/**
 * Runs the unsigned transaction on the RPC (no signature check, fresh blockhash) so a wrong amount, a missing
 * account or a program error shows up before the wallet is asked to sign. Returns null when it would succeed,
 * otherwise a short reason from the program logs.
 */
export async function simulateUnsigned(base64: string): Promise<string | null> {
  const res = await rpc<{ value: { err: unknown; logs: string[] | null } }>('simulateTransaction', [
    base64,
    { commitment: 'confirmed', encoding: 'base64', replaceRecentBlockhash: true, sigVerify: false },
  ])
  if (res.value.err === null) return null
  const logs = res.value.logs ?? []
  const line = [...logs].reverse().find((l) => /error|failed|insufficient/i.test(l)) ?? JSON.stringify(res.value.err)
  return line.replace(/^Program log: /, '').slice(0, 200)
}
