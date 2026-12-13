const key = process.env.COINGECKO_API_KEY
if (!key) throw new Error('COINGECKO_API_KEY is not set (see server/.env.example)')

const jwtSecret = process.env.JWT_SECRET
if (!jwtSecret) throw new Error('JWT_SECRET is not set (see server/.env.example)')

const plan = process.env.COINGECKO_PLAN === 'demo' ? 'demo' : 'pro'

export const env = {
  coingeckoBase: plan === 'pro' ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3',
  coingeckoHeader: plan === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key',
  coingeckoKey: key,
  jwtSecret,
  jupiterKey: process.env.JUPITER_API_KEY ?? null,
  port: Number(process.env.PORT ?? 8787),
  siwsDomain: process.env.SIWS_DOMAIN ?? 'pulse',
  solanaRpc: process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com',
}
