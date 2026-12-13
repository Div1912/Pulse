import { describe, expect, it } from 'vitest'

import { CATEGORIES, cleanSearch, isCategory, isXStock, MAJOR_MINTS, sameSymbol } from './majors'

describe('majors', () => {
  it('lists unique mints', () => {
    expect(new Set(MAJOR_MINTS).size).toBe(MAJOR_MINTS.length)
  })
  it('has unique mints per category and matches symbols loosely by case only', () => {
    for (const c of Object.values(CATEGORIES)) expect(new Set(c.tokens.map(([m]) => m)).size).toBe(c.tokens.length)
    expect(isCategory('memes')).toBe(true)
    expect(isCategory('trending')).toBe(false)
    expect(sameSymbol('JitoSOL', 'JITOSOL ')).toBe(true)
    expect(sameSymbol('WIF', 'WIFF')).toBe(false)
  })

  it('spots tokenized stocks', () => {
    expect(isXStock('Apple xStock', 'AAPLx')).toBe(true)
    expect(isXStock('Tesla', 'TSLAx')).toBe(true)
    expect(isXStock('Bonk', 'BONK')).toBe(false)
  })

  it('cleans a search', () => {
    expect(cleanSearch('  so   l ')).toBe('so l')
    expect(cleanSearch('a')).toBeNull()
    expect(cleanSearch(undefined)).toBeNull()
    expect(cleanSearch('x'.repeat(100))?.length).toBe(64)
  })
})
