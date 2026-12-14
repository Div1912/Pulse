import { generateKeyPairSync } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetFcm } from './fcm'
import { isFcmToken, isPushToken, sendPush } from './push'

const forget = vi.fn()
vi.mock('./alert-store', () => ({ forgetPushToken: (t: string) => forget(t) }))

const FCM_TOKEN = `abcdEFGH123:APA91b${'x'.repeat(120)}`
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
  publicKeyEncoding: { format: 'pem', type: 'spki' },
})

const reply = (status: number, body: unknown = {}) => ({
  json: () => Promise.resolve(body),
  ok: status >= 200 && status < 300,
  status,
})

beforeEach(() => {
  resetFcm()
  forget.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
    client_email: 'firebase-adminsdk@pulse-test.iam.gserviceaccount.com',
    private_key: privateKey,
    project_id: 'pulse-test',
    token_uri: 'https://oauth2.example.com/token',
  })
})

afterEach(() => {
  delete process.env.FIREBASE_SERVICE_ACCOUNT
  resetFcm()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('push tokens', () => {
  it('accepts FCM and Expo tokens and nothing else', () => {
    expect(isFcmToken(FCM_TOKEN)).toBe(true)
    expect(isPushToken('ExponentPushToken[abc]')).toBe(true)
    expect(isPushToken('hello')).toBe(false)
    expect(isPushToken(null)).toBe(false)
    expect(isPushToken(`a:${'b'.repeat(5000)}`)).toBe(false)
  })
})

describe('sendPush via Firebase', () => {
  it('gets a Google access token once, then sends the message to the project', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply(200, { access_token: 'ya29.test', expires_in: 3600 }))
      .mockResolvedValue(reply(200, { name: 'projects/pulse-test/messages/1' }))
    vi.stubGlobal('fetch', fetchMock)

    await sendPush({ body: 'b', categoryId: 'held_drop', data: { mint: 'M' }, title: 't', to: FCM_TOKEN })
    await sendPush({ body: 'b2', title: 't2', to: FCM_TOKEN })

    expect(fetchMock).toHaveBeenCalledTimes(3)
    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0] as [string, { body: URLSearchParams }]
    expect(tokenUrl).toBe('https://oauth2.example.com/token')
    expect(tokenInit.body.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer')
    expect(tokenInit.body.get('assertion')?.split('.')).toHaveLength(3)

    const [url, init] = fetchMock.mock.calls[1] as [string, { body: string; headers: Record<string, string> }]
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/pulse-test/messages:send')
    expect(init.headers.authorization).toBe('Bearer ya29.test')
    const message = (JSON.parse(init.body) as { message: Record<string, unknown> }).message
    expect(message).toEqual({
      android: { priority: 'HIGH' },
      data: { body: '{"mint":"M"}', categoryId: 'held_drop', channelId: 'alerts', message: 'b', title: 't' },
      token: FCM_TOKEN,
    })
    // No `notification` payload for action alerts, or Android would show it without the action buttons.
    expect(message).not.toHaveProperty('notification')

    const [, plainInit] = fetchMock.mock.calls[2] as [string, { body: string }]
    const plainMessage = (JSON.parse(plainInit.body) as { message: Record<string, unknown> }).message
    expect(plainMessage).toEqual({
      android: { notification: { channel_id: 'alerts' }, priority: 'HIGH' },
      data: { body: '{}', channelId: 'alerts', message: 'b2', title: 't2' },
      notification: { body: 'b2', title: 't2' },
      token: FCM_TOKEN,
    })
    expect(forget).not.toHaveBeenCalled()
  })

  it('forgets a token Firebase says is gone', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(reply(200, { access_token: 'ya29.test' }))
        .mockResolvedValue(reply(404, { error: { message: 'Requested entity was not found.', status: 'NOT_FOUND' } })),
    )
    await sendPush({ body: 'b', title: 't', to: FCM_TOKEN })
    expect(forget).toHaveBeenCalledWith(FCM_TOKEN)
  })

  it('keeps the token on other failures and never throws', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(reply(200, { access_token: 'ya29.test' }))
        .mockResolvedValue(reply(500)),
    )
    await expect(sendPush({ body: 'b', title: 't', to: FCM_TOKEN })).resolves.toBeUndefined()
    expect(forget).not.toHaveBeenCalled()
  })

  it('does nothing without a service account', async () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT
    resetFcm()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await sendPush({ body: 'b', title: 't', to: FCM_TOKEN })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('still sends Expo tokens through the Expo push API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(200))
    vi.stubGlobal('fetch', fetchMock)
    await sendPush({ body: 'b', title: 't', to: 'ExponentPushToken[abc]' })
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe('https://exp.host/--/api/v2/push/send')
  })
})
