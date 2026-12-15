import type { HistoryKind } from '../api-types'
import { env } from '../env'

/** Known mainnet SPL mints so external wallet activity renders human symbols without extra RPC calls. */
const KNOWN_MINTS: Record<string, { stable?: boolean; symbol: string }> = {
  '2zMMhcVQEXDtdEjfvsFS7S7D5oUodfJHE8vd1gnBouau': { symbol: 'PENGU' },
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': { symbol: 'RAY' },
  '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs': { symbol: 'ETH' },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { symbol: 'BONK' },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: { symbol: 'WIF' },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { stable: true, symbol: 'USDC' },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { stable: true, symbol: 'USDT' },
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: { symbol: 'PYTH' },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { symbol: 'JUP' },
  So11111111111111111111111111111111111111112: { symbol: 'SOL' },
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: { symbol: 'JTO' },
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: { symbol: 'ORCA' },
  rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof: { symbol: 'RENDER' },
}

const KNOWN_PROGRAMS: Record<string, string> = {
  '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8': 'Raydium',
  EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih: 'Phoenix Perps',
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: 'Jupiter',
  PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY: 'Phoenix',
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: 'Orca',
}

const SYSTEM_PROGRAMS = new Set([
  '11111111111111111111111111111111',
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
  'ComputeBudget111111111111111111111111111111',
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PNiK5bSQnHoGz2',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PNiK5bSQnHo2gbs',
])

export interface ParsedTxShape {
  blockTime?: number | null
  meta?: {
    err?: unknown
    fee?: number
    postBalances?: number[]
    postTokenBalances?: {
      mint?: string
      owner?: string
      uiTokenAmount?: { uiAmount?: number | null; uiAmountString?: string }
    }[]
    preBalances?: number[]
    preTokenBalances?: {
      mint?: string
      owner?: string
      uiTokenAmount?: { uiAmount?: number | null; uiAmountString?: string }
    }[]
  } | null
  transaction?: {
    message?: {
      accountKeys?: ({ pubkey?: string; signer?: boolean } | string)[]
      instructions?: {
        parsed?: { info?: Record<string, unknown>; type?: string }
        program?: string
        programId?: string
      }[]
    }
  }
}

export interface DecodedTxSummary {
  counterparty: string | null
  feeSol: number | null
  feeUsd: number | null
  incoming: boolean
  kind: HistoryKind
  ok: boolean
  programLabel: string | null
  signature: string
  subtitle: string | null
  symbol: string | null
  title: string
  tokenAmount: string | null
  usd: number | null
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

function fmtAmt(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 1000) return abs.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (abs >= 1) return abs.toFixed(abs >= 100 ? 2 : 4).replace(/\.?0+$/, '')
  return abs.toFixed(6).replace(/\.?0+$/, '')
}

function keyAt(keys: ({ pubkey?: string } | string)[], i: number): string {
  const k = keys[i]
  return typeof k === 'string' ? k : (k?.pubkey ?? '')
}

/** Pure decoder for a single jsonParsed Solana transaction relative to `wallet`. Exported for unit tests. */
export function decodeParsedTx(
  wallet: string,
  signature: string,
  tx: ParsedTxShape,
  solPriceUsd: number | null,
): DecodedTxSummary {
  const meta = tx.meta
  const ok = meta?.err === null || meta?.err === undefined
  const feeLamports = typeof meta?.fee === 'number' ? meta.fee : null
  const feeSol = feeLamports !== null ? feeLamports / 1e9 : null
  const feeUsd = feeSol !== null && solPriceUsd !== null && solPriceUsd > 0 ? feeSol * solPriceUsd : null

  const keys = tx.transaction?.message?.accountKeys ?? []
  const walletIdx = keys.findIndex((_, i) => keyAt(keys, i) === wallet)
  const feePayer = keys.length > 0 ? keyAt(keys, 0) : ''

  // Detect named DeFi programs touched by top-level instructions.
  const ixs = tx.transaction?.message?.instructions ?? []
  let programLabel: string | null = null
  for (const ix of ixs) {
    const pid = ix.programId ?? ''
    if (KNOWN_PROGRAMS[pid]) {
      programLabel = KNOWN_PROGRAMS[pid]
      break
    }
  }

  // Compute net SOL change for `wallet`, excluding the tx fee if `wallet` was the fee payer.
  let solDelta = 0
  if (walletIdx >= 0 && meta?.preBalances && meta?.postBalances) {
    const pre = meta.preBalances[walletIdx] ?? 0
    const post = meta.postBalances[walletIdx] ?? 0
    const rawDelta = post - pre + (feePayer === wallet && feeLamports !== null ? feeLamports : 0)
    solDelta = rawDelta / 1e9
  }

  // Compute net SPL token changes for `wallet`.
  const preTokens = new Map<string, number>()
  const postTokens = new Map<string, number>()
  for (const b of meta?.preTokenBalances ?? []) {
    if (b.owner !== wallet || !b.mint) continue
    const val = Number(b.uiTokenAmount?.uiAmountString ?? b.uiTokenAmount?.uiAmount ?? 0)
    preTokens.set(b.mint, (preTokens.get(b.mint) ?? 0) + (Number.isFinite(val) ? val : 0))
  }
  for (const b of meta?.postTokenBalances ?? []) {
    if (b.owner !== wallet || !b.mint) continue
    const val = Number(b.uiTokenAmount?.uiAmountString ?? b.uiTokenAmount?.uiAmount ?? 0)
    postTokens.set(b.mint, (postTokens.get(b.mint) ?? 0) + (Number.isFinite(val) ? val : 0))
  }
  const allMints = new Set([...preTokens.keys(), ...postTokens.keys()])
  const tokenDeltas: { delta: number; mint: string; stable: boolean; symbol: string }[] = []
  for (const mint of allMints) {
    const delta = (postTokens.get(mint) ?? 0) - (preTokens.get(mint) ?? 0)
    if (Math.abs(delta) < 1e-8) continue
    const known = KNOWN_MINTS[mint]
    tokenDeltas.push({
      delta,
      mint,
      stable: Boolean(known?.stable),
      symbol: known?.symbol ?? short(mint),
    })
  }

  // Try to spot a human counterparty from parsed transfer instructions.
  let counterparty: string | null = null
  for (const ix of ixs) {
    const info = ix.parsed?.info
    const type = ix.parsed?.type
    if (!info || !type) continue
    if (type === 'transfer' || type === 'transferChecked') {
      const src =
        typeof info.source === 'string' ? info.source : typeof info.authority === 'string' ? info.authority : null
      const dst = typeof info.destination === 'string' ? info.destination : null
      if (src && src !== wallet && (!dst || dst === wallet)) {
        counterparty = src
        break
      }
      if (dst && dst !== wallet && src === wallet) {
        counterparty = dst
        break
      }
    }
  }
  if (!counterparty && feePayer && feePayer !== wallet) counterparty = feePayer

  if (!ok) {
    return {
      counterparty,
      feeSol,
      feeUsd,
      incoming: false,
      kind: 'other',
      ok: false,
      programLabel,
      signature,
      subtitle: programLabel ? `${programLabel} · Failed on-chain` : 'Transaction reverted on Solana',
      symbol: null,
      title: programLabel ? `${programLabel} failed` : 'Failed transaction',
      tokenAmount: null,
      usd: null,
    }
  }

  // 1. Multi-asset swap (one asset down, another up)
  const positive = tokenDeltas.filter((t) => t.delta > 0)
  const negative = tokenDeltas.filter((t) => t.delta < 0)
  if (
    (positive.length > 0 && (negative.length > 0 || solDelta < -0.002)) ||
    (negative.length > 0 && solDelta > 0.002)
  ) {
    const gained = positive[0]
    const spent = negative[0]
    const fromSym = spent ? spent.symbol : 'SOL'
    const toSym = gained ? gained.symbol : 'SOL'
    const stableLeg = tokenDeltas.find((t) => t.stable)
    const usd = stableLeg
      ? Math.abs(stableLeg.delta)
      : solPriceUsd && Math.abs(solDelta) > 0.001
        ? Math.abs(solDelta) * solPriceUsd
        : null
    const amtText = gained ? `+${fmtAmt(gained.delta)} ${gained.symbol}` : `+${fmtAmt(solDelta)} SOL`
    return {
      counterparty,
      feeSol,
      feeUsd,
      incoming: true,
      kind: spent?.stable ? 'buy' : gained?.stable ? 'sell' : 'other',
      ok: true,
      programLabel,
      signature,
      subtitle: programLabel ? `${programLabel} · Swapped ${fromSym} → ${toSym}` : `Swapped ${fromSym} → ${toSym}`,
      symbol: toSym,
      title: `Swapped ${fromSym} → ${toSym}`,
      tokenAmount: amtText,
      usd,
    }
  }

  // 2. Single SPL token received or sent
  if (tokenDeltas.length === 1) {
    const t = tokenDeltas[0]!
    const incoming = t.delta > 0
    const amt = fmtAmt(t.delta)
    const usd = t.stable ? Math.abs(t.delta) : null
    const dir = incoming ? 'Received' : 'Sent'
    const sub = programLabel
      ? `${programLabel} · ${incoming ? 'Credited' : 'Debited'}`
      : counterparty
        ? `${incoming ? 'From' : 'To'} ${short(counterparty)}`
        : 'On-chain token transfer'
    return {
      counterparty,
      feeSol,
      feeUsd,
      incoming,
      kind: programLabel === 'Phoenix Perps' ? 'perp' : incoming ? 'received' : 'sent',
      ok: true,
      programLabel,
      signature,
      subtitle: sub,
      symbol: t.symbol,
      title: `${dir} ${amt} ${t.symbol}`,
      tokenAmount: `${incoming ? '+' : '−'}${amt} ${t.symbol}`,
      usd,
    }
  }

  // 3. Pure SOL received or sent (ignore dust rent changes < 0.0002 SOL unless pure system transfer)
  if (Math.abs(solDelta) >= 0.0002) {
    const incoming = solDelta > 0
    const amt = fmtAmt(solDelta)
    const usd = solPriceUsd && solPriceUsd > 0 ? Math.abs(solDelta) * solPriceUsd : null
    const dir = incoming ? 'Received' : 'Sent'
    const sub = programLabel
      ? `${programLabel}`
      : counterparty
        ? `${incoming ? 'From' : 'To'} ${short(counterparty)}`
        : 'Solana transfer'
    return {
      counterparty,
      feeSol,
      feeUsd,
      incoming,
      kind: incoming ? 'received' : 'sent',
      ok: true,
      programLabel,
      signature,
      subtitle: sub,
      symbol: 'SOL',
      title: `${dir} ${amt} SOL`,
      tokenAmount: `${incoming ? '+' : '−'}${amt} SOL`,
      usd,
    }
  }

  // 4. Program interaction / account setup (0 net transfer, just fee/rent)
  const hasAta = ixs.some((ix) => ix.programId === 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
  const nonSystemProgram = ixs.find((ix) => ix.programId && !SYSTEM_PROGRAMS.has(ix.programId))?.programId ?? null
  const label =
    programLabel ?? (hasAta ? 'Token account setup' : nonSystemProgram ? 'Program interaction' : 'Wallet activity')
  return {
    counterparty,
    feeSol,
    feeUsd,
    incoming: false,
    kind: programLabel === 'Phoenix Perps' ? 'perp' : 'other',
    ok: true,
    programLabel,
    signature,
    subtitle: programLabel
      ? `${programLabel} · On-chain contract call`
      : hasAta
        ? 'Created associated token account'
        : nonSystemProgram
          ? `Program ${short(nonSystemProgram)}`
          : 'Confirmed on Solana',
    symbol: null,
    title: label,
    tokenAmount: null,
    usd: null,
  }
}

const MAX_CACHE = 400
const txCache = new Map<string, DecodedTxSummary>()

function remember(key: string, summary: DecodedTxSummary) {
  txCache.set(key, summary)
  if (txCache.size > MAX_CACHE) {
    const oldest = txCache.keys().next().value
    if (oldest) txCache.delete(oldest)
  }
}

/**
 * Batch-fetches and decodes up to `maxBatch` uncached Solana transactions for `wallet` in a single JSON-RPC HTTP call.
 * Immutable confirmed signatures are cached in memory so repeated History loads are near-instant.
 */
export async function inspectTransactions(
  wallet: string,
  signatures: string[],
  solPriceUsd: number | null,
  maxBatch = 15,
): Promise<Map<string, DecodedTxSummary>> {
  const out = new Map<string, DecodedTxSummary>()
  const missing: string[] = []

  for (const sig of signatures) {
    const cached = txCache.get(`${wallet}:${sig}`)
    if (cached) {
      out.set(sig, cached)
    } else if (missing.length < maxBatch) {
      missing.push(sig)
    }
  }

  if (missing.length === 0) return out

  try {
    const batch = missing.map((sig, i) => ({
      id: i + 1,
      jsonrpc: '2.0',
      method: 'getTransaction',
      params: [sig, { commitment: 'confirmed', encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
    }))
    const response = await fetch(env.solanaRpc, {
      body: JSON.stringify(batch),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) return out
    const results = (await response.json()) as { id?: number; result?: ParsedTxShape | null }[]
    if (!Array.isArray(results)) return out
    for (const r of results) {
      const idx = typeof r.id === 'number' ? r.id - 1 : -1
      const sig = missing[idx]
      if (!sig || !r.result) continue
      const decoded = decodeParsedTx(wallet, sig, r.result, solPriceUsd)
      remember(`${wallet}:${sig}`, decoded)
      out.set(sig, decoded)
    }
  } catch {
    // RPC timeout or batch unsupported — fail open and return whatever was cached.
  }

  return out
}
