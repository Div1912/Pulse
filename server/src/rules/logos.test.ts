import { describe, expect, it } from 'vitest'

import { baseSymbol, pickLogos } from './logos'

describe('perp logos', () => {
  it('strips scaling prefixes only before a letter', () => {
    expect(baseSymbol('1000BONK')).toBe('bonk')
    expect(baseSymbol('kPEPE')).toBe('pepe')
    expect(baseSymbol('SOL')).toBe('sol')
    expect(baseSymbol('KAS')).toBe('kas')
  })

  it('takes the best ranked coin for a shared ticker and null when unknown', () => {
    const rows = [
      { image: 'fake-sol', market_cap_rank: 900, symbol: 'sol' },
      { image: 'real-sol', market_cap_rank: 6, symbol: 'sol' },
      { image: null, market_cap_rank: 1, symbol: 'eth' },
    ]
    expect(pickLogos(['SOL', 'ETH', 'ZZZ'], rows)).toEqual({ ETH: null, SOL: 'real-sol', ZZZ: null })
  })
})
