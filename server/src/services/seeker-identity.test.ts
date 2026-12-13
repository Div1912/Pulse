import { afterEach, describe, expect, it, vi } from 'vitest'

import { lookupSeekerIdentity } from './seeker-identity'

const W = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'

afterEach(() => vi.restoreAllMocks())

describe('lookupSeekerIdentity', () => {
  it('returns the Genesis flag and the .skr name', async () => {
    const id = await lookupSeekerIdentity(W, { genesis: async () => true, skr: async () => 'Orca' })
    expect(id).toEqual({ isGenesis: true, skrName: 'orca.skr' })
  })

  it('keeps a name that already ends in .skr and drops junk', async () => {
    expect(await lookupSeekerIdentity(W, { genesis: async () => false, skr: async () => 'degen.skr' })).toEqual({
      isGenesis: false,
      skrName: 'degen.skr',
    })
    expect((await lookupSeekerIdentity(W, { genesis: async () => false, skr: async () => '<b>x</b>' })).skrName).toBe(
      null,
    )
  })

  it('leaves out a field whose lookup failed, so the old value is kept', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const id = await lookupSeekerIdentity(W, {
      genesis: async () => {
        throw new Error('rpc 429')
      },
      skr: async () => null,
    })
    expect(id).toEqual({ skrName: null })
  })
})
