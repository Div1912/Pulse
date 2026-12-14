import { describe, expect, it } from 'vitest'

import { normaliseEvents, toDollars, toMs } from './global-predict'

describe('toDollars', () => {
  it('reads micro-USD, cents and dollars into 0–1 dollars', () => {
    expect(toDollars(850000)).toBe(0.85)
    expect(toDollars('640000')).toBe(0.64)
    expect(toDollars(64)).toBe(0.64)
    expect(toDollars(0.3)).toBe(0.3)
    expect(toDollars(1)).toBe(1)
  })
  it('refuses what cannot be a contract price', () => {
    expect(toDollars(-1)).toBeNull()
    expect(toDollars(5_000_000)).toBeNull()
    expect(toDollars('abc')).toBeNull()
    expect(toDollars(null)).toBeNull()
  })
})

describe('toMs', () => {
  it('takes seconds, milliseconds and ISO', () => {
    expect(toMs(1_800_000_000)).toBe(1_800_000_000_000)
    expect(toMs(1_800_000_000_000)).toBe(1_800_000_000_000)
    expect(toMs('2027-01-01T00:00:00Z')).toBe(Date.parse('2027-01-01T00:00:00Z'))
    expect(toMs(0)).toBeNull()
  })
})

const sample = {
  data: [
    {
      category: 'sports',
      eventId: 'EV-1',
      isLive: true,
      markets: [
        {
          closeTime: 1_800_000_000,
          marketId: 'POLY-1',
          metadata: { rulesPrimary: 'Resolves YES if India wins.', title: 'India to win' },
          pricing: {
            buyNoPriceUsd: 370000,
            buyYesPriceUsd: 640000,
            sellNoPriceUsd: 350000,
            sellYesPriceUsd: 620000,
            volume: 1_400_000_000_000,
          },
          result: null,
          status: 'open',
        },
        { metadata: { title: 'no id' } },
      ],
      metadata: { closeTime: 1_800_000_000, imageUrl: 'https://x/i.png', title: 'India vs Australia' },
      volumeUsd: 1_400_000_000_000,
    },
    { eventId: 'EV-2' },
  ],
}

describe('normaliseEvents', () => {
  it('maps the documented shape and drops broken rows', () => {
    const [event, ...rest] = normaliseEvents(sample)
    expect(rest).toHaveLength(0)
    expect(event).toMatchObject({
      category: 'sports',
      closeTime: 1_800_000_000_000,
      id: 'EV-1',
      imageUrl: 'https://x/i.png',
      isLive: true,
      title: 'India vs Australia',
      volumeUsd: 1_400_000,
    })
    expect(event?.markets).toEqual([
      {
        closeTime: 1_800_000_000_000,
        id: 'POLY-1',
        imageUrl: null,
        noBuy: 0.37,
        noSell: 0.35,
        resolveAt: null,
        result: null,
        rules: 'Resolves YES if India wins.',
        status: 'open',
        title: 'India to win',
        volumeUsd: 1_400_000,
        yesBuy: 0.64,
        yesSell: 0.62,
      },
    ])
  })
  it('accepts an events key or a bare array', () => {
    expect(normaliseEvents({ events: sample.data })).toHaveLength(1)
    expect(normaliseEvents(sample.data)).toHaveLength(1)
    expect(normaliseEvents(null)).toEqual([])
  })
})
