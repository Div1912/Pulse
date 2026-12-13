import { getPrimarySkrDomain } from '@solana-mobile/skr-domain'
import { hasSeekerGenesisToken } from '@solana-mobile/skr-genesis-token'
import { address, createSolanaRpc } from '@solana/kit'

export interface SeekerIdentity {
  /** The wallet holds a Seeker Genesis Token (2x Predict points, badge on the trader card). */
  isGenesis: boolean
  /** The wallet's primary `.skr` name, e.g. `orca.skr`, or null when it has none. */
  skrName: string | null
}

export interface SeekerLookups {
  genesis: (wallet: string) => Promise<boolean>
  skr: (wallet: string) => Promise<string | null>
}

const TIMEOUT_MS = 6000

// .skr names and Genesis Tokens only exist on mainnet. Same RPC as the rest of the server (env.solanaRpc).
let rpc: ReturnType<typeof createSolanaRpc> | null = null
const mainnet = () => (rpc ??= createSolanaRpc(process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com'))

export const chainLookups: SeekerLookups = {
  genesis: (wallet) => hasSeekerGenesisToken(mainnet(), address(wallet)),
  skr: (wallet) => getPrimarySkrDomain(mainnet(), address(wallet)),
}

const withTimeout = <T>(promise: Promise<T>) =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), TIMEOUT_MS).unref()),
  ])

const asSkr = (name: string | null) => {
  if (!name) return null
  const clean = name.trim().toLowerCase()
  if (!/^[a-z0-9-]{1,63}(\.skr)?$/.test(clean)) return null
  return clean.endsWith('.skr') ? clean : `${clean}.skr`
}

/**
 * Reads the wallet's Seeker Genesis Token and primary `.skr` name from the chain. A lookup that fails or is slow
 * returns `undefined` for that field, so the caller keeps what it already knew instead of wiping it.
 */
export async function lookupSeekerIdentity(
  wallet: string,
  lookups: SeekerLookups = chainLookups,
): Promise<Partial<SeekerIdentity>> {
  const [genesis, skr] = await Promise.allSettled([
    withTimeout(lookups.genesis(wallet)),
    withTimeout(lookups.skr(wallet)),
  ])
  if (genesis.status === 'rejected') console.error('genesis lookup failed', String(genesis.reason))
  if (skr.status === 'rejected') console.error('.skr lookup failed', String(skr.reason))
  return {
    ...(genesis.status === 'fulfilled' ? { isGenesis: genesis.value === true } : {}),
    ...(skr.status === 'fulfilled' ? { skrName: asSkr(skr.value) } : {}),
  }
}
