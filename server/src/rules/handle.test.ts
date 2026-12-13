import { describe, expect, it } from 'vitest'

import { handleProblem, normalizeHandle } from './handle'

describe('pulse usernames', () => {
  it('normalizes what people type', () => {
    expect(normalizeHandle(' Zack@Pulse ')).toBe('zack')
    expect(normalizeHandle('@zack')).toBe('zack')
    expect(normalizeHandle('zack.k')).toBe('zack.k')
  })
  it('accepts good names', () => {
    for (const n of ['zack', 'raj_01', 'a.b.c', '007']) expect(handleProblem(n)).toBeNull()
  })
  it('rejects bad shapes', () => {
    expect(handleProblem('ab')).toBe('short')
    expect(handleProblem('a'.repeat(21))).toBe('long')
    expect(handleProblem('_zack')).toBe('chars')
    expect(handleProblem('zack.')).toBe('chars')
    expect(handleProblem('za..ck')).toBe('chars')
    expect(handleProblem('zack-k')).toBe('chars')
    expect(handleProblem('zäck')).toBe('chars')
  })
  it('reserves names that could pose as Pulse or partners', () => {
    expect(handleProblem('pulse')).toBe('reserved')
    expect(handleProblem('sup.port')).toBe('reserved')
    expect(handleProblem('jupiter')).toBe('reserved')
  })
})
