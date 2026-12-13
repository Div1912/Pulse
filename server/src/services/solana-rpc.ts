import { env } from '../env'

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
