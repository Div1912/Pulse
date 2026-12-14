import { env } from '../env'
import { rawToDecimal } from '../rules/amount'

export const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'

export interface OnChainTokenAccount {
  balance: string
  decimals: number
  mint: string
  rawAmount: bigint
  uiAmount: number
}

const decimalsCache = new Map<string, number>()

/** Decimals of an SPL mint, read once from the Solana RPC and kept. */
export async function mintDecimals(mint: string): Promise<number> {
  const cached = decimalsCache.get(mint)
  if (cached !== undefined) return cached

  const response = await fetch(env.solanaRpc, {
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'getAccountInfo',
      params: [mint, { encoding: 'jsonParsed' }],
    }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`RPC ${response.status}`)
  const json = (await response.json()) as {
    result?: { value?: { data?: { parsed?: { info?: { decimals?: number } } } } | null }
  }
  const decimals = json.result?.value?.data?.parsed?.info?.decimals
  if (typeof decimals !== 'number') throw new Error('mint not found')
  decimalsCache.set(mint, decimals)
  return decimals
}

/** Raw (integer) amount of `mint` that `owner` holds across all of its token accounts, read live from the RPC. */
export async function tokenBalanceRaw(owner: string, mint: string): Promise<bigint> {
  const response = await fetch(env.solanaRpc, {
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'getTokenAccountsByOwner',
      params: [owner, { mint }, { encoding: 'jsonParsed' }],
    }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`RPC ${response.status}`)
  const json = (await response.json()) as {
    result?: { value?: { account: { data: { parsed?: { info?: { tokenAmount?: { amount?: string } } } } } }[] }
  }
  let total = 0n
  for (const entry of json.result?.value ?? []) {
    const amount = entry.account.data.parsed?.info?.tokenAmount?.amount
    if (amount && /^\d+$/.test(amount)) total += BigInt(amount)
  }
  return total
}

/** Lamports in `owner`'s main (SOL) balance, read live from the RPC. */
export async function solBalanceLamports(owner: string): Promise<bigint> {
  const response = await fetch(env.solanaRpc, {
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'getBalance', params: [owner] }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`RPC ${response.status}`)
  const json = (await response.json()) as { result?: { value?: number } }
  if (typeof json.result?.value !== 'number') throw new Error('balance not found')
  return BigInt(json.result.value)
}

interface ParsedTokenAccountEntry {
  account: {
    data: {
      parsed?: {
        info?: {
          mint?: string
          tokenAmount?: {
            amount?: string
            decimals?: number
          }
        }
      }
    }
  }
}

async function tokenAccountsByProgram(owner: string, programId: string): Promise<ParsedTokenAccountEntry[]> {
  const response = await fetch(env.solanaRpc, {
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'getTokenAccountsByOwner',
      params: [owner, { programId }, { encoding: 'jsonParsed' }],
    }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`RPC ${response.status}`)
  const json = (await response.json()) as {
    error?: { message?: string }
    result?: { value?: ParsedTokenAccountEntry[] }
  }
  if (json.error) throw new Error(json.error.message ?? 'RPC error')
  return json.result?.value ?? []
}

/**
 * All non-zero SPL and Token-2022 balances held by `owner`, read live from the Solana RPC.
 * Aggregates multiple accounts for the same mint and skips 0-decimal single-unit NFTs.
 */
export async function walletTokenAccounts(owner: string): Promise<OnChainTokenAccount[]> {
  const [spl, token2022] = await Promise.allSettled([
    tokenAccountsByProgram(owner, TOKEN_PROGRAM_ID),
    tokenAccountsByProgram(owner, TOKEN_2022_PROGRAM_ID),
  ])
  if (spl.status === 'rejected' && token2022.status === 'rejected') throw spl.reason

  const totals = new Map<string, { decimals: number; rawAmount: bigint }>()
  const entries = [
    ...(spl.status === 'fulfilled' ? spl.value : []),
    ...(token2022.status === 'fulfilled' ? token2022.value : []),
  ]
  for (const entry of entries) {
    const info = entry.account.data.parsed?.info
    const mint = info?.mint
    const amount = info?.tokenAmount?.amount
    const decimals = info?.tokenAmount?.decimals
    if (!mint || !amount || !/^\d+$/.test(amount) || typeof decimals !== 'number') continue
    const raw = BigInt(amount)
    if (raw <= 0n) continue
    const prev = totals.get(mint)
    totals.set(mint, { decimals, rawAmount: (prev?.rawAmount ?? 0n) + raw })
  }

  const out: OnChainTokenAccount[] = []
  for (const [mint, { decimals, rawAmount }] of totals) {
    if (decimals === 0 && rawAmount === 1n) continue
    const balance = rawToDecimal(rawAmount.toString(), decimals)
    const uiAmount = Number(balance)
    if (!Number.isFinite(uiAmount) || uiAmount <= 0) continue
    out.push({ balance, decimals, mint, rawAmount, uiAmount })
  }
  return out
}
