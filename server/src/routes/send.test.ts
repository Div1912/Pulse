import { beforeEach, describe, expect, it, vi } from 'vitest'

const A = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
const B = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'

vi.mock('../env', () => ({ env: { jupiterKey: 'test', solanaRpc: 'http://rpc.test' } }))
vi.mock('./auth', () => ({ walletFromRequest: async (h: string | undefined) => (h === 'Bearer a' ? A : null) }))
vi.mock('../persist', () => ({
  readJson: () => {
    throw new Error('none')
  },
  writeJson: () => undefined,
}))
const balance = vi.hoisted(() => ({ exists: true, sol: 2_000_000_000n }))
vi.mock('../services/solana-rpc', () => ({
  solBalanceLamports: async () => balance.sol,
  tokenBalanceRaw: async () => 0n,
}))
vi.mock('../services/coingecko/rest', () => ({
  solPriceUsd: async () => ({ value: { solana: { usd: 100 } } }),
  tokenPools: async () => ({ value: { data: [] } }),
}))
vi.mock('../services/jupiter-build', () => ({ waitForConfirmation: async () => true }))
vi.mock('../services/transfer-build', async (orig) => ({
  ...(await orig<typeof import('../services/transfer-build')>()),
  accountExists: async () => balance.exists,
  buildTransfer: async () => 'dHg=',
  sendSigned: async () => 'SIG1',
}))

const users = await import('../services/user-store')
const { send } = await import('./send')

const post = (path: string, body: unknown, auth = 'Bearer a') =>
  send.request(path, {
    body: JSON.stringify(body),
    headers: { authorization: auth, 'content-type': 'application/json' },
    method: 'POST',
  })

describe('send routes', () => {
  beforeEach(() => {
    balance.sol = 2_000_000_000n
    balance.exists = true
    users.upsertUser(A)
    users.upsertUser(B)
    users.setHandle(B, 'zack', 0)
  })

  it('needs sign-in', async () => {
    expect((await post('/send/build', { amount: '1', to: B }, 'Bearer x')).status).toBe(401)
  })

  it('sends SOL to a Pulse username, then logs it and lists the contact', async () => {
    const res = await post('/send/build', { amount: '0.5', mint: 'SOL', to: 'zack@pulse' })
    expect(res.status).toBe(200)
    const quote = (await res.json()) as {
      amountUsd: number
      firstTime: boolean
      requestId: string
      to: string
      toHandle: string
    }
    expect(quote.to).toBe(B)
    expect(quote.toHandle).toBe('zack')
    expect(quote.amountUsd).toBe(50)
    expect(quote.firstTime).toBe(true)

    const done = await post('/send/submit', { requestId: quote.requestId, signedTransaction: 'c2lnbmVk' })
    expect(((await done.json()) as { status: string }).status).toBe('success')

    const contacts = (await (
      await send.request('/send/contacts', { headers: { authorization: 'Bearer a' } })
    ).json()) as {
      contacts: { handle: string }[]
    }
    expect(contacts.contacts[0]?.handle).toBe('zack')

    const again = (await (await post('/send/build', { amount: '0.1', to: B })).json()) as { firstTime: boolean }
    expect(again.firstTime).toBe(false)
  })

  it('refuses an unknown name, your own wallet, and too little SOL', async () => {
    expect((await post('/send/build', { amount: '1', to: 'nobody@pulse' })).status).toBe(404)
    expect((await post('/send/build', { amount: '1', to: A })).status).toBe(400)
    balance.sol = 1000n
    expect((await post('/send/build', { amount: '1', to: B })).status).toBe(409)
  })

  it('refuses a bad amount', async () => {
    expect((await post('/send/build', { amount: '0.0000000001', to: B })).status).toBe(400)
  })

  it('a quote is used once', async () => {
    const quote = (await (await post('/send/build', { amount: '0.5', to: B })).json()) as { requestId: string }
    await post('/send/submit', { requestId: quote.requestId, signedTransaction: 'c2lnbmVk' })
    expect((await post('/send/submit', { requestId: quote.requestId, signedTransaction: 'c2lnbmVk' })).status).toBe(404)
  })

  it('refuses a send that would leave a sliver of SOL, which the chain would reject', async () => {
    balance.sol = 2_253_120n
    // 2,253,120 - 1,500,000 - fees (~5,000 + 1,600) leaves ~746,520 < 890,880
    const res = await post('/send/build', { amount: '0.0015', mint: 'SOL', to: B })
    expect(res.status).toBe(409)
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain('leave')
    expect((await post('/send/build', { amount: '0.001', mint: 'SOL', to: B })).status).toBe(200)
  })

  it('needs the minimum balance for the first SOL into a new wallet', async () => {
    balance.exists = false
    expect((await post('/send/build', { amount: '0.0005', mint: 'SOL', to: B })).status).toBe(409)
    expect((await post('/send/build', { amount: '0.001', mint: 'SOL', to: B })).status).toBe(200)
  })
})
