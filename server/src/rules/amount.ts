/** Exact decimal text for a raw integer amount: "12345" with 3 decimals -> "12.345". No floats. */
export function rawToDecimal(raw: string, decimals: number): string {
  const digits = raw.replace(/^0+(?=\d)/, '')
  if (decimals === 0) return digits
  const padded = digits.padStart(decimals + 1, '0')
  const whole = padded.slice(0, -decimals)
  const fraction = padded.slice(-decimals).replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : whole
}

/** `percent` % of a raw integer amount, rounded down. Integers only, so a sell never asks for more than the wallet has. */
export function percentOfRaw(raw: bigint, percent: number): bigint {
  return (raw * BigInt(percent)) / 100n
}

export const LAMPORTS_PER_SOL = 1_000_000_000
/** SOL kept back for network fees and rent when someone pays with SOL. */
export const SOL_FEE_RESERVE = 10_000_000n

/** Lamports worth `usd` at `solPriceUsd`, rounded down to whole lamports. */
export function usdToLamports(usd: number, solPriceUsd: number): bigint {
  return BigInt(Math.floor((usd / solPriceUsd) * LAMPORTS_PER_SOL))
}

export const lamportsToUsd = (lamports: bigint | number, solPriceUsd: number) =>
  (Number(lamports) / LAMPORTS_PER_SOL) * solPriceUsd
