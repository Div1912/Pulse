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
