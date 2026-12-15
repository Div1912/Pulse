import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const WALLET = '7xQp111111111111111111111111111111111111f3Lm'
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'

vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer ok' ? WALLET : null),
}))
vi.mock('../persist', () => ({
  readJson: () => {
    throw new Error('none')
  },
  writeJson: () => undefined,
}))
vi.mock('../services/alert-store', () => ({
  pushTokenOf: () => null,
}))

const { resetInboxStore, listInbox, INBOX_TTL_MS } = await import('../services/inbox-store')
const { pulseLink, resetLinkPairs } = await import('./link')

describe('Pulse Link (C5) and Lens Inbox (C6)', () => {
  const app = new Hono()
  app.route('/', pulseLink)

  beforeEach(() => {
    resetInboxStore()
    resetLinkPairs()
  })

  it('pairs, sends from desktop to inbox, rejects wrong token, revokes, and expires after 48h', async () => {
    const auth = { authorization: 'Bearer ok', 'content-type': 'application/json' }
    const pairRes = await app.request('http://localhost:8787/link/pair', { headers: auth, method: 'POST' })
    expect(pairRes.status).toBe(200)
    const pair = (await pairRes.json()) as { code: string; token: string; url: string }
    expect(pair.code).toHaveLength(6)
    expect(pair.url).toContain(`/l/${pair.code}`)

    // Wrong token rejected
    const bad = await app.request('/link/send', {
      body: JSON.stringify({ code: pair.code, text: JUP, token: 'wrong-token' }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(bad.status).toBe(401)

    // Valid desktop send lands in inbox with resolved mint
    const sent = await app.request('/link/send', {
      body: JSON.stringify({ code: pair.code, text: `https://birdeye.so/token/${JUP}`, token: pair.token }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(sent.status).toBe(201)

    const inboxRes = await app.request('/inbox', { headers: auth })
    const inbox = (await inboxRes.json()) as { items: { id: string; mint: string; status: string }[] }
    expect(inbox.items).toHaveLength(1)
    expect(inbox.items[0]?.mint).toBe(JUP)
    expect(inbox.items[0]?.status).toBe('new')

    // 48h expiry test
    const expired = listInbox(WALLET, Date.now() + INBOX_TTL_MS + 1000)
    expect(expired[0]?.status).toBe('expired')

    // Status update works
    const patch = await app.request(`/inbox/${inbox.items[0]!.id}`, {
      body: JSON.stringify({ status: 'traded' }),
      headers: auth,
      method: 'PATCH',
    })
    expect(patch.status).toBe(200)

    // Revoking stops future sends
    await app.request('/link/pair', { headers: auth, method: 'DELETE' })
    const afterRevoke = await app.request('/link/send', {
      body: JSON.stringify({ code: pair.code, text: JUP, token: pair.token }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(afterRevoke.status).toBe(401)
  })
})
