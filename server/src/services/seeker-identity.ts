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
const mainnet = () =>
  (rpc ??= createSolanaRpc(
    process.env.SOLANA_RPC_URL ||
      (process.env.HELIUS_API_KEY
        ? `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(process.env.HELIUS_API_KEY)}`
        : 'https://api.mainnet-beta.solana.com'),
  ))

export const chainLookups: SeekerLookups = {
  genesis: (wallet) => hasSeekerGenesisToken(mainnet(), address(wallet)),
  skr: (wallet) => getPrimarySkrDomain(mainnet(), address(wallet)),
}

const withTimeout = <T>(promise: Promise<T>) =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), TIMEOUT_MS).unref()),
  ])

export const asSkr = (name: string | null) => {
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

// ---- .skr names for other wallets (smart wallets, follows, alerts, leaderboard) ----

const NAME_TTL_MS = 24 * 60 * 60_000
const MISS_TTL_MS = 6 * 60 * 60_000
const PARALLEL = 5
const names = new Map<string, { at: number; name: string | null }>()

/** The `.skr` name already looked up for this wallet, or null. Never waits on the chain. */
export function skrNameOf(wallet: string): string | null {
  return names.get(wallet)?.name ?? null
}

/**
 * Looks up `.skr` names for wallets not seen in the last day (6 h for wallets without one), a few at a time.
 * Failures are not cached, so the next call tries again.
 */
export async function resolveSkrNames(
  wallets: readonly string[],
  lookup: SeekerLookups['skr'] = chainLookups.skr,
  now = Date.now(),
): Promise<void> {
  const due = [...new Set(wallets)].filter((w) => {
    const hit = names.get(w)
    return !hit || now - hit.at > (hit.name ? NAME_TTL_MS : MISS_TTL_MS)
  })
  for (let i = 0; i < due.length; i += PARALLEL) {
    await Promise.all(
      due.slice(i, i + PARALLEL).map(async (wallet) => {
        try {
          names.set(wallet, { at: now, name: asSkr(await withTimeout(lookup(wallet))) })
        } catch {
          // RPC busy or slow: keep the address for now.
        }
      }),
    )
  }
}

export const resetSkrNames = () => names.clear()
