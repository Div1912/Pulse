/** A token chosen on the Trade screen. */
export type TradeToken = {
  balance: number | null
  imageUrl: string | null
  mint: string
  name: string
  priceUsd?: number | null
  symbol: string
  valueUsd?: number | null
}

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'
export const SOL_FEE_RESERVE = 0.01
export const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
