import * as SecureStore from 'expo-secure-store'

import { api, ApiError } from '@/shared/api/client'
import type { ExitsResponse, TriggerCancel, TriggerCraft, TriggerSession } from '@/shared/api/types'

/**
 * Real take-profit / stop-loss orders through Jupiter Trigger V2 (plan §07). Jupiter holds the tokens in the user's
 * own vault and sells when a level is hit, even while Pulse is closed. Every deposit and withdrawal is signed in the
 * user's wallet. The Jupiter session tokens stay on this phone (SecureStore); the Pulse server never stores them.
 */
export interface Signer {
  signText: (text: string) => Promise<Uint8Array>
  signBase64Transaction: (base64: string) => Promise<string>
}

export type OrderChoice = { slPct: number; tpPct: number } | { trailPct: number }

const key = (wallet: string) => `pulse.jupiter.${wallet}`

async function stored(wallet: string): Promise<TriggerSession | null> {
  try {
    const raw = await SecureStore.getItemAsync(key(wallet))
    return raw ? (JSON.parse(raw) as TriggerSession) : null
  } catch {
    return null
  }
}

const keep = (wallet: string, s: TriggerSession) => SecureStore.setItemAsync(key(wallet), JSON.stringify(s))
export const forgetJupiterSession = (wallet: string) => SecureStore.deleteItemAsync(key(wallet)).catch(() => undefined)

/** A Jupiter access token: the saved one, a refreshed one, or a new session (the wallet signs Jupiter's text once). */
async function jupiterToken(pulseToken: string, wallet: string, signer: Signer, fresh = false): Promise<string> {
  const saved = fresh ? null : await stored(wallet)
  if (saved && Date.parse(saved.expiresAt) - Date.now() > 60_000) return saved.accessToken
  if (saved) {
    try {
      const next = await api<TriggerSession>('/trigger/auth/refresh', {
        body: { refreshToken: saved.refreshToken },
        method: 'POST',
        token: pulseToken,
      })
      await keep(wallet, next)
      return next.accessToken
    } catch {
      // Refresh token expired or was rotated elsewhere: sign in to Jupiter again below.
    }
  }
  const { challenge } = await api<{ challenge: string }>('/trigger/auth/challenge', {
    method: 'POST',
    token: pulseToken,
  })
  const signed = await signer.signText(challenge)
  const session = await api<TriggerSession>('/trigger/auth/verify', {
    body: { signature: Array.from(signed) },
    method: 'POST',
    token: pulseToken,
  })
  await keep(wallet, session)
  return session.accessToken
}

/** Runs a Jupiter call, starting a fresh Jupiter session once if the saved one was rejected. */
async function withJupiter<T>(
  pulseToken: string,
  wallet: string,
  signer: Signer,
  run: (jup: string) => Promise<T>,
): Promise<T> {
  try {
    return await run(await jupiterToken(pulseToken, wallet, signer))
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'jupiter_session') throw error
    await forgetJupiterSession(wallet)
    return run(await jupiterToken(pulseToken, wallet, signer, true))
  }
}

/** Deposit into the vault + create the OCO or trailing order. Returns the exits with the new order. */
export async function createJupiterOrder(args: {
  amountRaw: string | null
  choice: OrderChoice
  mint: string
  pulseToken: string
  signer: Signer
  wallet: string
}): Promise<ExitsResponse> {
  const { pulseToken, signer, wallet } = args
  return withJupiter(pulseToken, wallet, signer, async (jup) => {
    const headers = { 'x-jupiter-token': jup }
    const craft = await api<TriggerCraft>('/trigger/craft', {
      body: { amountRaw: args.amountRaw ?? undefined, mint: args.mint, ...args.choice },
      headers,
      method: 'POST',
      timeoutMs: 20_000,
      token: pulseToken,
    })
    const signedTransaction = await signer.signBase64Transaction(craft.transaction)
    return api<ExitsResponse>('/trigger/orders', {
      body: { requestId: craft.requestId, signedTransaction },
      headers,
      method: 'POST',
      timeoutMs: 30_000,
      token: pulseToken,
    })
  })
}

/** Cancels the order: Jupiter returns the tokens from the vault in a withdrawal the wallet signs. */
export async function cancelJupiterOrder(args: {
  mint: string
  pulseToken: string
  signer: Signer
  wallet: string
}): Promise<ExitsResponse> {
  const { mint, pulseToken, signer, wallet } = args
  return withJupiter(pulseToken, wallet, signer, async (jup) => {
    const headers = { 'x-jupiter-token': jup }
    const start = await api<TriggerCancel>(`/trigger/orders/${mint}/cancel`, {
      headers,
      method: 'POST',
      timeoutMs: 20_000,
      token: pulseToken,
    })
    const signedTransaction = await signer.signBase64Transaction(start.transaction)
    return api<ExitsResponse>(`/trigger/orders/${mint}/confirm-cancel`, {
      body: { requestId: start.requestId, signedTransaction },
      headers,
      method: 'POST',
      timeoutMs: 30_000,
      token: pulseToken,
    })
  })
}
