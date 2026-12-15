import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  blockhash,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createTransactionMessage,
  getBase58Decoder,
  getBase64Encoder,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from '@solana/kit'

import { env } from '../env'
import { JupiterError } from './jupiter'

/**
 * Fast sells (plan §07 "Priority fees"): Jupiter `/build` with a high compute-unit price, so a sell lands during a
 * crash. Pulse assembles the transaction (fee payer = the seller), sizes the compute limit by simulation, shows the
 * priority fee before signing, and sends the signed transaction through Jupiter `/submit`. Pulse never signs it.
 */
const COMPUTE_BUDGET = 'ComputeBudget111111111111111111111111111111'
const SIM_LIMIT = 1_400_000
const FALLBACK_LIMIT = 400_000

export interface ApiInstruction {
  programId: string
  accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[]
  data: string
}

export interface BuildResponse {
  inAmount: string
  outAmount: string
  computeBudgetInstructions?: ApiInstruction[]
  setupInstructions?: ApiInstruction[]
  swapInstruction: ApiInstruction
  cleanupInstruction?: ApiInstruction | null
  otherInstructions?: ApiInstruction[]
  addressesByLookupTableAddress?: Record<string, string[]> | null
  blockhashWithMetadata: { blockhash: number[]; lastValidBlockHeight: number }
  computeUnitPrice?: number | string | null
}

const role = (a: { isSigner: boolean; isWritable: boolean }) =>
  a.isSigner
    ? a.isWritable
      ? AccountRole.WRITABLE_SIGNER
      : AccountRole.READONLY_SIGNER
    : a.isWritable
      ? AccountRole.WRITABLE
      : AccountRole.READONLY

export const toInstruction = (ix: ApiInstruction): Instruction => ({
  accounts: ix.accounts.map((a) => ({ address: address(a.pubkey), role: role(a) })),
  data: new Uint8Array(getBase64Encoder().encode(ix.data)),
  programAddress: address(ix.programId),
})

/** The compute-unit price (micro-lamports) in Jupiter's compute-budget instructions, or null. */
export function unitPriceOf(res: Pick<BuildResponse, 'computeBudgetInstructions' | 'computeUnitPrice'>): bigint | null {
  if (res.computeUnitPrice !== undefined && res.computeUnitPrice !== null) return BigInt(res.computeUnitPrice)
  for (const ix of res.computeBudgetInstructions ?? []) {
    if (ix.programId !== COMPUTE_BUDGET) continue
    const data = getBase64Encoder().encode(ix.data)
    if (data[0] !== 3 || data.length < 9) continue
    let v = 0n
    for (let i = 8; i >= 1; i--) v = (v << 8n) | BigInt(data[i] ?? 0)
    return v
  }
  return null
}

/** SetComputeUnitLimit, built by hand (instruction 2, u32 little-endian). */
export function computeLimitIx(units: number): Instruction {
  const data = new Uint8Array(5)
  data[0] = 2
  new DataView(data.buffer).setUint32(1, units, true)
  return { accounts: [], data, programAddress: address(COMPUTE_BUDGET) }
}

/** Priority fee in lamports: price (micro-lamports per unit) × units ÷ 1,000,000, rounded up. */
export const priorityLamports = (unitPrice: bigint, units: number) =>
  (unitPrice * BigInt(units) + 999_999n) / 1_000_000n

function assemble(res: BuildResponse, taker: string, units: number): string {
  const instructions = [
    computeLimitIx(units),
    ...(res.computeBudgetInstructions ?? []).map(toInstruction),
    ...(res.setupInstructions ?? []).map(toInstruction),
    toInstruction(res.swapInstruction),
    ...(res.cleanupInstruction ? [toInstruction(res.cleanupInstruction)] : []),
    ...(res.otherInstructions ?? []).map(toInstruction),
  ]
  const lifetime = {
    blockhash: blockhash(getBase58Decoder().decode(Uint8Array.from(res.blockhashWithMetadata.blockhash))),
    lastValidBlockHeight: BigInt(res.blockhashWithMetadata.lastValidBlockHeight),
  }
  const tables: Record<Address, Address[]> = {}
  for (const [table, addrs] of Object.entries(res.addressesByLookupTableAddress ?? {})) {
    tables[address(table)] = addrs.map((a) => address(a))
  }
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(address(taker), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(lifetime, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
    (m) => compressTransactionMessageUsingAddressLookupTables(m, tables),
  )
  return getBase64EncodedWireTransaction(compileTransaction(message))
}

async function simulateUnits(base64: string): Promise<number | null> {
  try {
    const response = await fetch(env.solanaRpc, {
      body: JSON.stringify({
        id: 1,
        jsonrpc: '2.0',
        method: 'simulateTransaction',
        params: [base64, { encoding: 'base64', replaceRecentBlockhash: true, sigVerify: false }],
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
      signal: AbortSignal.timeout(8000),
    })
    const json = (await response.json()) as { result?: { value?: { err: unknown; unitsConsumed?: number } } }
    const units = json.result?.value?.unitsConsumed
    return json.result?.value?.err ? null : typeof units === 'number' && units > 0 ? units : null
  } catch {
    return null
  }
}

async function jup<T>(url: string, init?: RequestInit): Promise<T> {
  if (!env.jupiterKey) throw new JupiterError(503, 'Swaps are not set up on the server yet.')
  const response = await fetch(url, {
    ...init,
    headers: { accept: 'application/json', 'content-type': 'application/json', 'x-api-key': env.jupiterKey },
    signal: AbortSignal.timeout(15_000),
  })
  const body = (await response.json().catch(() => null)) as T | null
  if (!response.ok || body === null) {
    // Keep Jupiter's own reason (slippage, expired blockhash, bad signature…) so the app can show it.
    const reason = (body as { error?: unknown } | null)?.error
    throw new JupiterError(
      response.status,
      typeof reason === 'string' && reason ? `Jupiter ${response.status}: ${reason}` : `Jupiter ${response.status}`,
    )
  }
  return body
}

export interface FastSell {
  transaction: string
  outAmount: string
  /** Priority fee the seller pays on top of the base network fee. */
  priorityLamports: bigint
}

/** A sell with a high ("veryHigh", 75th percentile) priority fee, ready for the wallet to sign. */
export async function buildFastSell(args: {
  amount: string
  inputMint: string
  outputMint: string
  taker: string
}): Promise<FastSell> {
  const params = new URLSearchParams({ ...args, computeUnitPricePercentile: 'veryHigh', slippageBps: 'rtse' })
  const res = await jup<BuildResponse>(`https://api.jup.ag/swap/v2/build?${params.toString()}`)
  const used = await simulateUnits(assemble(res, args.taker, SIM_LIMIT))
  const units = used === null ? FALLBACK_LIMIT : Math.min(SIM_LIMIT, Math.ceil(used * 1.2))
  const price = unitPriceOf(res) ?? 0n
  return {
    outAmount: res.outAmount,
    priorityLamports: priorityLamports(price, units),
    transaction: assemble(res, args.taker, units),
  }
}

/** Sends the signed fast sell through Jupiter's landing service. */
export const submitSigned = (signedTransaction: string) =>
  jup<{ signature?: string }>('https://api.jup.ag/tx/v1/submit', {
    body: JSON.stringify({ signedTransaction }),
    method: 'POST',
  })

/** Waits up to `ms` for the transaction to be confirmed. true = landed, false = failed on chain, null = unknown. */
export async function waitForConfirmation(signature: string, ms = 30_000): Promise<boolean | null> {
  const until = Date.now() + ms
  while (Date.now() < until) {
    try {
      const response = await fetch(env.solanaRpc, {
        body: JSON.stringify({
          id: 1,
          jsonrpc: '2.0',
          method: 'getSignatureStatuses',
          params: [[signature], { searchTransactionHistory: false }],
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
        signal: AbortSignal.timeout(5000),
      })
      const json = (await response.json()) as {
        result?: { value?: ({ err: unknown; confirmationStatus?: string } | null)[] }
      }
      const status = json.result?.value?.[0]
      if (status?.err) return false
      if (status && (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized'))
        return true
    } catch {
      // try again
    }
    await new Promise((r) => setTimeout(r, 1500))
  }
  return null
}
