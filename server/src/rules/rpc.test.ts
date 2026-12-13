import { describe, expect, it, vi } from 'vitest'

describe('Solana RPC choice', () => {
  it('builds the Helius URL from HELIUS_API_KEY and names the provider without the key', async () => {
    vi.resetModules()
    vi.stubEnv('COINGECKO_API_KEY', 'k')
    vi.stubEnv('JWT_SECRET', 's')
    vi.stubEnv('SOLANA_RPC_URL', '')
    vi.stubEnv('HELIUS_API_KEY', 'abc')
    const { env, rpcProvider } = await import('../env')
    expect(env.solanaRpc).toBe('https://mainnet.helius-rpc.com/?api-key=abc')
    expect(rpcProvider(env.solanaRpc)).toBe('Helius')
    expect(rpcProvider('https://x.solana-mainnet.quiknode.pro/123/')).toBe('QuickNode')
    expect(rpcProvider('https://api.mainnet-beta.solana.com')).toBe('public mainnet (rate-limited)')
    vi.unstubAllEnvs()
  })
})
