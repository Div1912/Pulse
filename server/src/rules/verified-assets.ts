export type VerifiedAssetClass =
  'native_wrapped' | 'wrapped_bridge' | 'liquid_staking' | 'stablecoin' | 'protocol_token'

export interface VerifiedAssetProfile {
  assetClass: VerifiedAssetClass
  classificationLabel: string
  concentrationDetail: string
  custodialConcentrationExpected: boolean
  freezeDetail: string
  mintDetail: string
  protocolMintControlled: boolean
  symbol: string
}

/**
 * Canonical Solana asset registry for protocol-aware risk assessment.
 *
 * Bridges (WBTC, WETH, cbBTC, tBTC), audited liquid staking tokens (JupSOL, JitoSOL, mSOL, bSOL, INF),
 * regulated stablecoins (USDC, USDT, PYUSD, EURC, USDS), and SPL Wrapped SOL legitimately use
 * protocol-controlled minting and/or concentrate balances in bridge, staking, and DEX vaults.
 * Flagging those mechanisms as "Danger" misleads traders and obscures real unverified rug risks.
 */
const VERIFIED_ASSETS: Record<string, VerifiedAssetProfile> = {
  // Native SOL (SPL Wrapped SOL)
  So11111111111111111111111111111111111111112: {
    assetClass: 'native_wrapped',
    classificationLabel: 'Native SOL (SPL wrapped)',
    concentrationDetail: 'WSOL DEX & bridge vaults (not native SOL)',
    custodialConcentrationExpected: true,
    freezeDetail: 'None (SPL native wrap)',
    mintDetail: 'SPL Token wrap (native SOL has no mint authority)',
    protocolMintControlled: true,
    symbol: 'SOL',
  },

  // Canonical Wrapped / Bridged Assets
  '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh': {
    assetClass: 'wrapped_bridge',
    classificationLabel: 'Wrapped asset · Wormhole',
    concentrationDetail: 'Bridge & DeFi liquidity vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed (Wormhole)',
    mintDetail: 'Protocol bridge mint (Wormhole Portal)',
    protocolMintControlled: true,
    symbol: 'WBTC',
  },
  '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs': {
    assetClass: 'wrapped_bridge',
    classificationLabel: 'Wrapped asset · Wormhole',
    concentrationDetail: 'Bridge & DeFi liquidity vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed (Wormhole)',
    mintDetail: 'Protocol bridge mint (Wormhole Portal)',
    protocolMintControlled: true,
    symbol: 'WETH',
  },
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: {
    assetClass: 'wrapped_bridge',
    classificationLabel: 'Wrapped asset · Coinbase',
    concentrationDetail: 'Custodial & DeFi liquidity vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Custodial issuer (Coinbase)',
    mintDetail: 'Custodial issuer mint (Coinbase)',
    protocolMintControlled: true,
    symbol: 'cbBTC',
  },
  '6DNSN2BJsaPFdFFc1zP37kkeNe4Usc1Sqkzr9C9vPWcU': {
    assetClass: 'wrapped_bridge',
    classificationLabel: 'Wrapped asset · Threshold',
    concentrationDetail: 'Bridge & DeFi liquidity vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed (Threshold)',
    mintDetail: 'Protocol bridge mint (Threshold tBTC)',
    protocolMintControlled: true,
    symbol: 'tBTC',
  },

  // Audited Liquid Staking Tokens (LSTs)
  jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v: {
    assetClass: 'liquid_staking',
    classificationLabel: 'Liquid staking · Jupiter',
    concentrationDetail: 'DeFi pools & staking vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'None (SPL stake pool)',
    mintDetail: 'Stake pool program mint (Jupiter)',
    protocolMintControlled: true,
    symbol: 'JupSOL',
  },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: {
    assetClass: 'liquid_staking',
    classificationLabel: 'Liquid staking · Jito',
    concentrationDetail: 'DeFi pools & staking vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'None (SPL stake pool)',
    mintDetail: 'Stake pool program mint (Jito)',
    protocolMintControlled: true,
    symbol: 'JitoSOL',
  },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: {
    assetClass: 'liquid_staking',
    classificationLabel: 'Liquid staking · Marinade',
    concentrationDetail: 'DeFi pools & staking vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'None (Marinade stake pool)',
    mintDetail: 'Stake pool program mint (Marinade)',
    protocolMintControlled: true,
    symbol: 'mSOL',
  },
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: {
    assetClass: 'liquid_staking',
    classificationLabel: 'Liquid staking · BlazeStake',
    concentrationDetail: 'DeFi pools & staking vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'None (SPL stake pool)',
    mintDetail: 'Stake pool program mint (BlazeStake)',
    protocolMintControlled: true,
    symbol: 'bSOL',
  },
  '5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm': {
    assetClass: 'liquid_staking',
    classificationLabel: 'Liquid staking · Sanctum',
    concentrationDetail: 'Sanctum Infinity & DeFi pools',
    custodialConcentrationExpected: true,
    freezeDetail: 'None (Sanctum Infinity)',
    mintDetail: 'Protocol basket mint (Sanctum INF)',
    protocolMintControlled: true,
    symbol: 'INF',
  },
  Dso1bDeDjCQxTrWHqUUi63oBvV7Mdm6WaobLbQ7gnPQ: {
    assetClass: 'liquid_staking',
    classificationLabel: 'Liquid staking · Drift',
    concentrationDetail: 'DeFi pools & staking vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'None (SPL stake pool)',
    mintDetail: 'Stake pool program mint (Drift)',
    protocolMintControlled: true,
    symbol: 'dSOL',
  },
  he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A: {
    assetClass: 'liquid_staking',
    classificationLabel: 'Liquid staking · Helius',
    concentrationDetail: 'DeFi pools & staking vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'None (SPL stake pool)',
    mintDetail: 'Stake pool program mint (Helius)',
    protocolMintControlled: true,
    symbol: 'hSOL',
  },

  // Regulated / Protocol Stablecoins
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
    assetClass: 'stablecoin',
    classificationLabel: 'Stablecoin · Circle',
    concentrationDetail: 'Exchange & DeFi reserves',
    custodialConcentrationExpected: true,
    freezeDetail: 'Regulated issuer (Circle)',
    mintDetail: 'Regulated issuer mint (Circle)',
    protocolMintControlled: true,
    symbol: 'USDC',
  },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: {
    assetClass: 'stablecoin',
    classificationLabel: 'Stablecoin · Tether',
    concentrationDetail: 'Exchange & DeFi reserves',
    custodialConcentrationExpected: true,
    freezeDetail: 'Issuer freeze authority (Tether)',
    mintDetail: 'Issuer mint authority (Tether)',
    protocolMintControlled: true,
    symbol: 'USDT',
  },
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': {
    assetClass: 'stablecoin',
    classificationLabel: 'Stablecoin · Paxos',
    concentrationDetail: 'Exchange & DeFi reserves',
    custodialConcentrationExpected: true,
    freezeDetail: 'Regulated issuer (Paxos)',
    mintDetail: 'Regulated issuer mint (Paxos)',
    protocolMintControlled: true,
    symbol: 'PYUSD',
  },
  HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr: {
    assetClass: 'stablecoin',
    classificationLabel: 'Stablecoin · Circle',
    concentrationDetail: 'Exchange & DeFi reserves',
    custodialConcentrationExpected: true,
    freezeDetail: 'Regulated issuer (Circle)',
    mintDetail: 'Regulated issuer mint (Circle)',
    protocolMintControlled: true,
    symbol: 'EURC',
  },
  USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA: {
    assetClass: 'stablecoin',
    classificationLabel: 'Stablecoin · Sky',
    concentrationDetail: 'Bridge & DeFi reserves',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed (Sky)',
    mintDetail: 'Protocol bridge mint (Sky USDS)',
    protocolMintControlled: true,
    symbol: 'USDS',
  },

  // Verified Canonical Solana Protocol Tokens
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified protocol · Jupiter',
    concentrationDetail: 'DAO treasury & vesting vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed',
    mintDetail: 'DAO/protocol authority',
    protocolMintControlled: true,
    symbol: 'JUP',
  },
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified protocol · Pyth',
    concentrationDetail: 'DAO treasury & staking vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed',
    mintDetail: 'Protocol authority',
    protocolMintControlled: false,
    symbol: 'PYTH',
  },
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified protocol · Jito',
    concentrationDetail: 'DAO treasury & vesting vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed',
    mintDetail: 'Protocol authority',
    protocolMintControlled: false,
    symbol: 'JTO',
  },
  rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof: {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified protocol · Render',
    concentrationDetail: 'Exchange & bridge vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed',
    mintDetail: 'Protocol burn and mint bridge (Render)',
    protocolMintControlled: true,
    symbol: 'RENDER',
  },
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified protocol · Raydium',
    concentrationDetail: 'Protocol & exchange vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed',
    mintDetail: 'Protocol authority',
    protocolMintControlled: false,
    symbol: 'RAY',
  },
  DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7: {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified protocol · Drift',
    concentrationDetail: 'DAO treasury & staking vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed',
    mintDetail: 'Protocol authority',
    protocolMintControlled: false,
    symbol: 'DRIFT',
  },
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified protocol · Orca',
    concentrationDetail: 'Treasury & exchange vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed',
    mintDetail: 'Protocol authority',
    protocolMintControlled: false,
    symbol: 'ORCA',
  },
  hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux: {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified protocol · Helium',
    concentrationDetail: 'Protocol & exchange vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed',
    mintDetail: 'Protocol emissions mint (Helium)',
    protocolMintControlled: true,
    symbol: 'HNT',
  },
  '85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ': {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified protocol · Wormhole',
    concentrationDetail: 'DAO treasury & NTT bridge vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed',
    mintDetail: 'Native Token Transfer bridge (Wormhole)',
    protocolMintControlled: true,
    symbol: 'W',
  },
  KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS: {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified protocol · Kamino',
    concentrationDetail: 'Treasury & staking vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'Protocol managed',
    mintDetail: 'Protocol authority',
    protocolMintControlled: false,
    symbol: 'KMNO',
  },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified Solana token · BONK',
    concentrationDetail: 'Exchange & DAO vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'None',
    mintDetail: 'Renounced',
    protocolMintControlled: false,
    symbol: 'BONK',
  },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: {
    assetClass: 'protocol_token',
    classificationLabel: 'Verified Solana token · WIF',
    concentrationDetail: 'Exchange & liquidity vaults',
    custodialConcentrationExpected: true,
    freezeDetail: 'None',
    mintDetail: 'Renounced',
    protocolMintControlled: false,
    symbol: 'WIF',
  },
}

export function getVerifiedAsset(mint: string): VerifiedAssetProfile | null {
  return VERIFIED_ASSETS[mint] ?? null
}
