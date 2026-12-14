const key = process.env.COINGECKO_API_KEY
if (!key) throw new Error('COINGECKO_API_KEY is not set (see server/.env.example)')

const jwtSecret = process.env.JWT_SECRET
if (!jwtSecret) throw new Error('JWT_SECRET is not set (see server/.env.example)')

/**
 * Solana RPC (plan §08: Helius or QuickNode). HELIUS_API_KEY builds the Helius mainnet URL; SOLANA_RPC_URL takes any
 * URL (a QuickNode endpoint, for example); the public endpoint is the rate-limited fallback.
 */
const helius = process.env.HELIUS_API_KEY
const solanaRpc = process.env.SOLANA_RPC_URL
  ? process.env.SOLANA_RPC_URL
  : helius
    ? `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(helius)}`
    : 'https://api.mainnet-beta.solana.com'

/** Which RPC provider is in use, for the start-up log (never the URL, which holds the key). */
export const rpcProvider = (url: string) =>
  url.includes('helius')
    ? 'Helius'
    : url.includes('quiknode') || url.includes('quicknode')
      ? 'QuickNode'
      : url.includes('mainnet-beta')
        ? 'public mainnet (rate-limited)'
        : 'custom'

const plan = process.env.COINGECKO_PLAN === 'demo' ? 'demo' : 'pro'

export const env = {
  coingeckoBase: plan === 'pro' ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3',
  coingeckoHeader: plan === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key',
  coingeckoKey: key,
  groqKey: process.env.GROQ_API_KEY?.trim() || null,
  groqModel: process.env.GROQ_MODEL?.trim() || 'meta-llama/llama-4-scout-17b-16e-instruct',
  jwtSecret,
  jupiterKey: process.env.JUPITER_API_KEY ?? null,
  port: Number(process.env.PORT ?? 8787),
  siwsDomain: process.env.SIWS_DOMAIN ?? 'pulse',
  solanaRpc,
}
