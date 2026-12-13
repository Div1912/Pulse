import { describe, expect, it } from 'vitest'

import { cleanSearch, MAJOR_MINTS } from './majors'

describe('majors', () => {
  it('lists unique mints', () => {
    expect(new Set(MAJOR_MINTS).size).toBe(MAJOR_MINTS.length)
  })
  it('cleans a search', () => {
    expect(cleanSearch('  so   l ')).toBe('so l')
    expect(cleanSearch('a')).toBeNull()
    expect(cleanSearch(undefined)).toBeNull()
    expect(cleanSearch('x'.repeat(100))?.length).toBe(64)
  })
})
