import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { importPKCS8, SignJWT } from 'jose'

/**
 * Firebase Cloud Messaging (HTTP v1), called straight from the server with the Firebase service account.
 * The service account is a secret: it only ever comes from FIREBASE_SERVICE_ACCOUNT (the JSON itself, for Railway)
 * or FIREBASE_SERVICE_ACCOUNT_FILE (a path, for local use), never from the app or git.
 */
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'

interface ServiceAccount {
  client_email: string
  private_key: string
  project_id: string
  token_uri: string
}

export type FcmResult = 'failed' | 'not_configured' | 'sent' | 'unregistered'

let account: ServiceAccount | null | undefined
let cached: { expiresAt: number; token: string } | null = null

function loadAccount(): ServiceAccount | null {
  if (account !== undefined) return account
  account = null
  try {
    const file = process.env.FIREBASE_SERVICE_ACCOUNT_FILE
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT || (file ? readFileSync(resolve(process.cwd(), file), 'utf8') : '')
    if (!raw) return account
    const json = JSON.parse(raw) as Partial<ServiceAccount>
    if (json.client_email && json.private_key && json.project_id) {
      const tokenUri = (json.token_uri ?? 'https://oauth2.googleapis.com/token').replace(
        '://oauth2.google.com/',
        '://oauth2.googleapis.com/',
      )
      account = {
        client_email: json.client_email,
        private_key: json.private_key,
        project_id: json.project_id,
        token_uri: tokenUri,
      }
    } else console.error('Firebase service account is missing client_email, private_key or project_id')
  } catch (error) {
    console.error('Firebase service account could not be read', error instanceof Error ? error.message : error)
  }
  return account
}

/** Which Firebase project pushes go to, or null when push is not set up. Never returns the key. */
export const fcmProject = () => loadAccount()?.project_id ?? null

export function resetFcm() {
  account = undefined
  cached = null
}

async function accessToken(acc: ServiceAccount): Promise<string> {
  const now = Date.now()
  if (cached && cached.expiresAt - 60_000 > now) return cached.token
  const key = await importPKCS8(acc.private_key, 'RS256')
  const iat = Math.floor(now / 1000)
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(acc.client_email)
    .setAudience(acc.token_uri)
    .setIssuedAt(iat)
    .setExpirationTime(iat + 3600)
    .sign(key)
  const response = await fetch(acc.token_uri, {
    body: new URLSearchParams({ assertion, grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer' }),
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`Google token endpoint answered ${response.status}`)
  const json = (await response.json()) as { access_token?: string; expires_in?: number }
  if (!json.access_token) throw new Error('Google token endpoint sent no access token')
  cached = { expiresAt: now + (json.expires_in ?? 3600) * 1000, token: json.access_token }
  return cached.token
}

export async function sendFcm(args: {
  body: string
  categoryId?: string
  channelId?: string
  data?: Record<string, string>
  tag?: string
  title: string
  token: string
}): Promise<FcmResult> {
  const acc = loadAccount()
  if (!acc) return 'not_configured'
  const channel = args.channelId ?? 'alerts'
  try {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${acc.project_id}/messages:send`, {
      // Action notifications (with `categoryId`) stay data-only so expo-notifications builds the buttons locally.
      // Plain alerts (test push, onboarding confirmation, morning summary, Trade Lens outcome, Trade Watch) include
      // a `notification` block on their channel so Android shows/updates them reliably in both foreground & background.
      body: JSON.stringify({
        message: {
          android: args.categoryId
            ? { priority: 'HIGH' }
            : { notification: { channel_id: channel, ...(args.tag ? { tag: args.tag } : {}) }, priority: 'HIGH' },
          data: {
            body: JSON.stringify(args.data ?? {}),
            channelId: channel,
            message: args.body,
            title: args.title,
            ...(args.categoryId ? { categoryId: args.categoryId } : {}),
            ...(args.tag ? { tag: args.tag } : {}),
          },
          ...(args.categoryId ? {} : { notification: { body: args.body, title: args.title } }),
          token: args.token,
        },
      }),
      headers: { authorization: `Bearer ${await accessToken(acc)}`, 'content-type': 'application/json' },
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    })
    if (response.ok) return 'sent'
    if (response.status === 401) cached = null
    const detail = (await response.json().catch(() => null)) as { error?: { message?: string; status?: string } } | null
    console.error('fcm push failed', response.status, detail?.error?.status ?? '', detail?.error?.message ?? '')
    // 404 UNREGISTERED: the app was uninstalled or the token rotated, so it can never be reached again.
    return response.status === 404 ? 'unregistered' : 'failed'
  } catch (error) {
    const detail =
      error instanceof Error
        ? error.cause
          ? `${error.message} (${String(error.cause)})`
          : error.message
        : String(error)
    console.error('fcm push failed', detail)
    return 'failed'
  }
}
