import { describe, expect, it } from 'vitest'

import { parseSolanaLink } from './link-parse'

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const WIF = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'
const POOL = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE'

describe('parseSolanaLink (R5)', () => {
  it('parses DexScreener, Birdeye, pump.fun, jup.ag, Solscan, GeckoTerminal, GMGN, Axiom, Photon, Raydium, and text CAs', () => {
    // 1. DexScreener pair with tracking params
    expect(parseSolanaLink(`https://dexscreener.com/solana/${POOL}?utm_source=twitter&maker=1`)).toEqual({
      kind: 'pool',
      pool: POOL,
      source: 'dexscreener',
    })
    // 2. DexScreener mobile subdomain & lowercase browser URL
    expect(parseSolanaLink(`https://m.dexscreener.com/solana/${POOL}`)).toEqual({
      kind: 'pool',
      pool: POOL,
      source: 'dexscreener',
    })
    expect(parseSolanaLink(`https://dexscreener.com/solana/${POOL.toLowerCase()}`)).toEqual({
      kind: 'pool',
      pool: POOL.toLowerCase(),
      source: 'dexscreener',
    })
    // 3. Birdeye standard
    expect(parseSolanaLink(`https://birdeye.so/token/${JUP}?chain=solana`)).toEqual({
      kind: 'mint',
      mint: JUP,
      source: 'birdeye',
    })
    // 4. Birdeye solana path
    expect(parseSolanaLink(`https://www.birdeye.so/solana/token/${WIF}`)).toEqual({
      kind: 'mint',
      mint: WIF,
      source: 'birdeye',
    })
    // 5. pump.fun /coin/<mint>
    expect(parseSolanaLink(`https://pump.fun/coin/${WIF}?ref=abc`)).toEqual({
      kind: 'mint',
      mint: WIF,
      source: 'pump.fun',
    })
    // 6. pump.fun bare /<mint>
    expect(parseSolanaLink(`https://pump.fun/${WIF}`)).toEqual({
      kind: 'mint',
      mint: WIF,
      source: 'pump.fun',
    })
    // 7. Jupiter swap path SOL-mint
    expect(parseSolanaLink(`https://jup.ag/swap/SOL-${JUP}`)).toEqual({
      kind: 'mint',
      mint: JUP,
      source: 'jup.ag',
    })
    // 8. Jupiter tokens path
    expect(parseSolanaLink(`https://jup.ag/tokens/${JUP}`)).toEqual({
      kind: 'mint',
      mint: JUP,
      source: 'jup.ag',
    })
    // 9. Jupiter query params
    expect(
      parseSolanaLink(`https://jup.ag/swap?inputMint=So11111111111111111111111111111111111111112&outputMint=${WIF}`),
    ).toEqual({
      kind: 'mint',
      mint: WIF,
      source: 'jup.ag',
    })
    // 10. Jupiter symbol pair
    expect(parseSolanaLink('https://jup.ag/swap/USDC-BONK')).toEqual({
      kind: 'symbol',
      source: 'jup.ag',
      symbol: 'BONK',
    })
    // 11. Solscan token link
    expect(parseSolanaLink(`https://solscan.io/token/${JUP}#analytics`)).toEqual({
      kind: 'mint',
      mint: JUP,
      source: 'solscan',
    })
    // 12. GeckoTerminal pool link
    expect(parseSolanaLink(`https://www.geckoterminal.com/solana/pools/${POOL}`)).toEqual({
      kind: 'pool',
      pool: POOL,
      source: 'geckoterminal',
    })
    // 13. GMGN token link with ref prefix
    expect(parseSolanaLink(`https://gmgn.ai/sol/token/ref123_${WIF}`)).toEqual({
      kind: 'mint',
      mint: WIF,
      source: 'gmgn',
    })
    // 14. Axiom pool link
    expect(parseSolanaLink(`https://axiom.trade/meme/${POOL}`)).toEqual({
      kind: 'pool',
      pool: POOL,
      source: 'axiom',
    })
    // 15. Photon LP link
    expect(parseSolanaLink(`https://photon-sol.tinyastro.io/en/lp/${POOL}`)).toEqual({
      kind: 'pool',
      pool: POOL,
      source: 'photon-sol',
    })
    // 16. BullX address query
    expect(parseSolanaLink(`https://bullx.io/terminal?chainId=1399811149&address=${WIF}`)).toEqual({
      kind: 'mint',
      mint: WIF,
      source: 'bullx',
    })
    // 17. Raydium swap query
    expect(parseSolanaLink(`https://raydium.io/swap/?inputMint=sol&outputMint=${JUP}`)).toEqual({
      kind: 'mint',
      mint: JUP,
      source: 'raydium',
    })
    // 18. X/Twitter post text with embedded CA
    expect(parseSolanaLink(`Check out $WIF on https://x.com/user/status/123456789 CA: ${WIF}`)).toEqual({
      kind: 'mint',
      mint: WIF,
      source: 'text',
    })
    // 19. Text with $TICKER only
    expect(parseSolanaLink('Long $BONK breakout looking clean')).toEqual({
      kind: 'symbol',
      source: 'text',
      symbol: 'BONK',
    })
    // 20. Bare mint
    expect(parseSolanaLink(JUP)).toEqual({ kind: 'mint', mint: JUP, source: 'mint' })
    // 21. Unknown link returns clear message
    expect(parseSolanaLink('https://example.com/hello-world').kind).toBe('unknown')
  })
})
