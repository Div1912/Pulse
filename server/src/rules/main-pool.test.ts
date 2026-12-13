import { describe, expect, it } from 'vitest'

import { pickMainPool } from './main-pool'

const pool = (name: string, base: string, reserve: string) => ({
  attributes: { name, reserve_in_usd: reserve },
  relationships: { base_token: { data: { id: `solana_${base}` } } },
})

describe('pickMainPool', () => {
  it('ignores a bigger pool where the token is only the quote side', () => {
    const pools = [
      pool('OTHER / SOL', 'OTHER', '9000000'),
      pool('SOL / USDC', 'SOL', '1000'),
      pool('SOL / X', 'SOL', '50'),
    ]
    expect(pickMainPool(pools, 'SOL')?.attributes.name).toBe('SOL / USDC')
  })

  it('returns null when the token is never the base', () => {
    expect(pickMainPool([pool('OTHER / SOL', 'OTHER', '5')], 'SOL')).toBeNull()
  })
})
