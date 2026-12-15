import { describe, expect, it } from 'vitest'

import { buildTokenLinks, sanitizeExternalUrl } from './token-links'

const MINT = 'So11111111111111111111111111111111111111112'

describe('buildTokenLinks (R4)', () => {
  it('returns allow-listed website, X, Telegram, DexScreener, and Solscan links when present', () => {
    const links = buildTokenLinks(MINT, {
      telegram_handle: '@solana_community',
      twitter_handle: '@solana',
      websites: ['https://solana.com'],
    })
    expect(links).toEqual({
      dexscreener: `https://dexscreener.com/solana/${MINT}`,
      solscan: `https://solscan.io/token/${MINT}`,
      telegram: 'https://t.me/solana_community',
      twitter: 'https://x.com/solana',
      website: 'https://solana.com/',
    })
  })

  it('hides missing or unsafe links (javascript:, http:, IP literals, non-matching social hosts)', () => {
    const links = buildTokenLinks(MINT, {
      telegram_handle: 'https://evil.example/phish',
      twitter_handle: 'javascript:alert(1)',
      websites: ['javascript:alert(1)', 'http://insecure.example', 'https://192.168.1.1/login'],
    })
    expect(links.website).toBeNull()
    expect(links.twitter).toBeNull()
    expect(links.telegram).toBeNull()
    expect(links.dexscreener).toContain(MINT)
    expect(links.solscan).toContain(MINT)
  })

  it('rejects credentials in external URLs', () => {
    expect(sanitizeExternalUrl('https://user:pass@solana.com')).toBeNull()
  })
})
