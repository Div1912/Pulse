const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const DEXSCREENER_ID = /^[A-Za-z0-9]{32,48}$/
const BASE58_IN_TEXT = /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/g
const TICKER_IN_TEXT = /\$([A-Za-z][A-Za-z0-9]{1,11})\b/
const STABLE_OR_SOL_MINTS = new Set([
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
])

export type ParsedSolanaLink =
  | { kind: 'mint'; mint: string; source: string }
  | { kind: 'pool'; pool: string; source: string }
  | { kind: 'symbol'; symbol: string; source: string }
  | { kind: 'unknown'; reason: string }

function pickNonQuoteMint(candidates: string[]): string | null {
  const valid = candidates.filter((c) => BASE58.test(c))
  if (valid.length === 0) return null
  return valid.find((m) => !STABLE_OR_SOL_MINTS.has(m)) ?? valid[0]!
}

function tryParseUrl(raw: string): URL | null {
  const match = raw.match(/https?:\/\/[^\s"'<>]+/i)
  const candidate = match ? match[0] : /^[a-z0-9.-]+\.[a-z]{2,}\/\S+/i.test(raw) ? `https://${raw}` : null
  if (!candidate) return null
  try {
    return new URL(candidate)
  } catch {
    return null
  }
}

/**
 * Pure parser for Solana token / pair links and pasted text (R5):
 * Supports DexScreener, Birdeye, pump.fun, Jupiter (jup.ag), Solscan, GeckoTerminal, GMGN, Axiom, Photon, Raydium,
 * X/Twitter posts containing a CA or $TICKER, and raw Solana mints.
 */
export function parseSolanaLink(rawInput: string): ParsedSolanaLink {
  const raw = rawInput.trim()
  if (!raw) return { kind: 'unknown', reason: 'Paste a Solana link or token address.' }

  // 1. Bare Solana mint
  if (BASE58.test(raw)) {
    return { kind: 'mint', mint: raw, source: 'mint' }
  }

  // 2. URL parsing
  const url = tryParseUrl(raw)
  if (url) {
    const host = url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '')
    const parts = url.pathname
      .split('/')
      .map((s) => decodeURIComponent(s).trim())
      .filter(Boolean)

    // DexScreener: dexscreener.com/solana/<pairOrMint> (browser URLs often lowercase Base58 chars like L -> l, I -> i)
    if (
      host === 'dexscreener.com' &&
      parts[0]?.toLowerCase() === 'solana' &&
      parts[1] &&
      DEXSCREENER_ID.test(parts[1])
    ) {
      return { kind: 'pool', pool: parts[1], source: 'dexscreener' }
    }

    // Birdeye: birdeye.so/token/<mint> or birdeye.so/solana/token/<mint>
    if (host === 'birdeye.so') {
      const idx = parts.findIndex((p) => p.toLowerCase() === 'token')
      const cand = idx >= 0 ? parts[idx + 1] : null
      if (cand && BASE58.test(cand)) return { kind: 'mint', mint: cand, source: 'birdeye' }
    }

    // pump.fun: pump.fun/coin/<mint> or pump.fun/<mint>
    if (host === 'pump.fun') {
      const cand = parts[0]?.toLowerCase() === 'coin' ? parts[1] : parts[0]
      if (cand && BASE58.test(cand)) return { kind: 'mint', mint: cand, source: 'pump.fun' }
    }

    // Jupiter: jup.ag/swap/SOL-<mint>, jup.ag/tokens/<mint>, jup.ag/swap?outputMint=<mint>
    if (host === 'jup.ag' || host.endsWith('.jup.ag')) {
      const qOut = url.searchParams.get('outputMint') ?? url.searchParams.get('buy')
      const qIn = url.searchParams.get('inputMint') ?? url.searchParams.get('sell')
      const fromQuery = pickNonQuoteMint([qOut ?? '', qIn ?? ''])
      if (fromQuery) return { kind: 'mint', mint: fromQuery, source: 'jup.ag' }

      if (parts[0]?.toLowerCase() === 'tokens' && parts[1] && BASE58.test(parts[1])) {
        return { kind: 'mint', mint: parts[1], source: 'jup.ag' }
      }
      if (parts[0]?.toLowerCase() === 'swap' && parts[1]) {
        const legs = parts[1].split('-')
        const mint = pickNonQuoteMint(legs)
        if (mint) return { kind: 'mint', mint, source: 'jup.ag' }
        const sym = legs.find((l) => /^[A-Za-z][A-Za-z0-9]{1,11}$/.test(l) && !/^(SOL|USDC|USDT)$/i.test(l))
        if (sym) return { kind: 'symbol', source: 'jup.ag', symbol: sym.toUpperCase() }
      }
    }

    // Solscan: solscan.io/token/<mint>
    if (host === 'solscan.io' && parts[0]?.toLowerCase() === 'token' && parts[1] && BASE58.test(parts[1])) {
      return { kind: 'mint', mint: parts[1], source: 'solscan' }
    }

    // GeckoTerminal: geckoterminal.com/solana/pools/<pool>
    if (
      host === 'geckoterminal.com' &&
      parts[0]?.toLowerCase() === 'solana' &&
      parts[1]?.toLowerCase() === 'pools' &&
      parts[2] &&
      BASE58.test(parts[2])
    ) {
      return { kind: 'pool', pool: parts[2], source: 'geckoterminal' }
    }

    // GMGN: gmgn.ai/sol/token/<mint>
    if (host === 'gmgn.ai' && parts[0]?.toLowerCase() === 'sol' && parts[1]?.toLowerCase() === 'token' && parts[2]) {
      const cleaned = parts[2].includes('_') ? parts[2].split('_').pop()! : parts[2]
      if (BASE58.test(cleaned)) return { kind: 'mint', mint: cleaned, source: 'gmgn' }
    }

    // Axiom / Photon / BullX: .../meme/<pool> or .../lp/<pool> or ?address=<mint>
    if (host.includes('axiom.trade') || host.includes('tinyastro.io') || host.includes('bullx.io')) {
      const qAddr = url.searchParams.get('address') ?? url.searchParams.get('token')
      if (qAddr && BASE58.test(qAddr)) return { kind: 'mint', mint: qAddr, source: host.split('.')[0] ?? 'terminal' }
      const last = parts[parts.length - 1]
      if (last && BASE58.test(last)) return { kind: 'pool', pool: last, source: host.split('.')[0] ?? 'terminal' }
    }

    // Raydium: raydium.io/swap/?inputMint=...&outputMint=<mint>
    if (host === 'raydium.io') {
      const mint = pickNonQuoteMint([
        url.searchParams.get('outputMint') ?? '',
        url.searchParams.get('inputMint') ?? '',
        url.searchParams.get('outputCurrency') ?? '',
      ])
      if (mint) return { kind: 'mint', mint, source: 'raydium' }
    }

    // Generic fallback: any Solana address in URL query or path (except X status IDs which are numeric)
    if (host !== 'x.com' && host !== 'twitter.com') {
      const all = [...parts, ...url.searchParams.values()].filter((s) => BASE58.test(s) && !/^\d+$/.test(s))
      const mint = pickNonQuoteMint(all)
      if (mint) return { kind: 'mint', mint, source: host }
    }
  }

  // 3. Text fallback (e.g. copied X / Telegram post containing a CA or $TICKER)
  const textMints = [...raw.matchAll(BASE58_IN_TEXT)].map((m) => m[1]!).filter((s) => !/^\d+$/.test(s))
  const foundMint = pickNonQuoteMint(textMints)
  if (foundMint) return { kind: 'mint', mint: foundMint, source: 'text' }

  const ticker = raw.match(TICKER_IN_TEXT)
  if (ticker?.[1]) return { kind: 'symbol', source: 'text', symbol: ticker[1].toUpperCase() }

  return { kind: 'unknown', reason: 'Could not find a Solana token address or supported DEX link.' }
}
