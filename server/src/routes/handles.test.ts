import { beforeEach, describe, expect, it, vi } from 'vitest'

const A = 'A1111111111111111111111111111111111111111'
const B = 'B1111111111111111111111111111111111111111'

vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer a' ? A : h === 'Bearer b' ? B : null),
}))
vi.mock('../persist', () => ({
  flushPersistence: async () => undefined,
  flushStoreNow: async () => true,
  readJson: () => {
    throw new Error('none')
  },
  writeJson: () => undefined,
}))

const store = await import('../services/user-store')
const { handles } = await import('./handles')

const put = (auth: string, handle: string) =>
  handles.request('/me/handle', {
    body: JSON.stringify({ handle }),
    headers: { authorization: auth, 'content-type': 'application/json' },
    method: 'PUT',
  })

describe('username routes', () => {
  beforeEach(() => {
    store.upsertUser(A)
    store.upsertUser(B)
  })

  it('sets a name and resolves it both ways', async () => {
    expect((await put('Bearer a', 'Zack@Pulse')).status).toBe(200)
    const found = (await (await handles.request('/handles/zack@pulse')).json()) as { wallet: string }
    expect(found.wallet).toBe(A)
    const back = (await (await handles.request(`/handles/by-wallet/${A}`)).json()) as { handle: string }
    expect(back.handle).toBe('zack')
  })

  it('refuses a name someone else has', async () => {
    await put('Bearer a', 'zack')
    expect((await put('Bearer b', 'zack')).status).toBe(409)
    const check = (await (
      await handles.request('/handles/check/zack', { headers: { authorization: 'Bearer b' } })
    ).json()) as {
      available: boolean
    }
    expect(check.available).toBe(false)
  })

  it('holds a name you leave, so nobody else can take it at once', async () => {
    await put('Bearer a', 'zack')
    await put('Bearer a', 'zack2')
    expect((await put('Bearer b', 'zack')).status).toBe(409)
    // The owner can take it back.
    expect((await put('Bearer a', 'zack')).status).toBe(200)
  })

  it('refuses bad and reserved names', async () => {
    expect((await put('Bearer a', 'pulse')).status).toBe(400)
    expect((await put('Bearer a', 'a')).status).toBe(400)
  })

  it('needs sign-in to set a name', async () => {
    expect((await put('Bearer x', 'someone')).status).toBe(401)
  })

  it('answers 404 for an unknown name', async () => {
    expect((await handles.request('/handles/nobody')).status).toBe(404)
  })

  it('searches handles by prefix, substring, and 1-char typo', async () => {
    await put('Bearer a', 'bkbh')
    await put('Bearer b', 'ujjwal2421')

    const prefix = (await (await handles.request('/handles/search?q=ujjwal')).json()) as {
      handles: { handle: string; wallet: string }[]
    }
    expect(prefix.handles[0]?.handle).toBe('ujjwal2421')
    expect(prefix.handles[0]?.wallet).toBe(B)

    const typo = (await (await handles.request('/handles/search?q=ujwal2421')).json()) as {
      handles: { handle: string }[]
    }
    expect(typo.handles[0]?.handle).toBe('ujjwal2421')
  })
})
