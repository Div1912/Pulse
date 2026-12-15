import { env } from '../env'

/**
 * Jupiter Trigger API V2 (plan §07): take-profit / stop-loss as one OCO order, or a trailing stop, held in the user's
 * Jupiter vault and executed by Jupiter's keeper even while Pulse is closed. Pulse only proxies the calls so the
 * Jupiter API key stays on the server. The user's Jupiter tokens come from the app on each call and are never stored
 * here; every deposit and withdrawal is a transaction the user signs in their own wallet.
 */
const BASE = 'https://api.jup.ag/trigger/v2'

export class TriggerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function call<T>(path: string, init: { body?: unknown; method?: string; token?: string } = {}): Promise<T> {
  if (!env.jupiterKey) throw new TriggerError(503, 'Jupiter orders are not set up on the server yet.')
  const headers: Record<string, string> = {
    accept: 'application/json',
    'content-type': 'application/json',
    'x-api-key': env.jupiterKey,
  }
  if (init.token) headers.authorization = `Bearer ${init.token}`
  const response = await fetch(`${BASE}${path}`, {
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers,
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    signal: AbortSignal.timeout(20_000),
  })
  const body = (await response.json().catch(() => null)) as (T & { error?: string; message?: string }) | null
  if (!response.ok || body === null) {
    const detail = body?.error ?? body?.message ?? ''
    throw new TriggerError(response.status, `Jupiter trigger ${response.status}${detail ? `: ${detail}` : ''}`)
  }
  return body
}

export interface TriggerTokens {
  accessToken: string
  refreshToken: string
  expiresAt: string
}

export const challenge = (walletPubkey: string) =>
  call<{ type: 'message'; challenge: string }>('/auth/challenge', { body: { type: 'message', walletPubkey } })

export const verify = (walletPubkey: string, signatureBase58: string) =>
  call<TriggerTokens>('/auth/verify', {
    body: { authMode: 'access_refresh', signature: signatureBase58, type: 'message', walletPubkey },
  })

export const refresh = (refreshToken: string) => call<TriggerTokens>('/auth/refresh', { body: { refreshToken } })

/** The user's vault, registering it the first time. */
export async function ensureVault(token: string): Promise<string> {
  try {
    return (await call<{ vaultPubkey: string }>('/vault', { token })).vaultPubkey
  } catch (error) {
    if (!(error instanceof TriggerError) || error.status === 401) throw error
    return (await call<{ vaultPubkey: string }>('/vault/register', { token })).vaultPubkey
  }
}

export const craftDeposit = (
  token: string,
  args: { amount: string; inputMint: string; outputMint: string; subType: 'oco' | 'single'; userAddress: string },
) =>
  call<{ requestId: string; transaction: string }>('/deposit/craft', {
    body: {
      amount: args.amount,
      inputMint: args.inputMint,
      orderSubType: args.subType,
      orderType: 'price',
      outputMint: args.outputMint,
      userAddress: args.userAddress,
    },
    token,
  })

export type PriceOrder =
  | { kind: 'oco'; slPriceUsd: number; tpPriceUsd: number }
  | { kind: 'trail'; trailingBps: number }
  | { kind: 'limit'; triggerPriceUsd: number; condition: 'above' | 'below'; triggerMint?: string }

export const createPriceOrder = (
  token: string,
  args: {
    depositRequestId: string
    depositSignedTx: string
    expiresAt: number
    inputAmount: string
    inputMint: string
    order: PriceOrder
    outputMint: string
    userPubkey: string
  },
) =>
  call<{ id: string; txSignature: string | null; depositConfirmed: boolean }>('/orders/price', {
    body: {
      depositRequestId: args.depositRequestId,
      depositSignedTx: args.depositSignedTx,
      expiresAt: args.expiresAt,
      inputAmount: args.inputAmount,
      inputMint: args.inputMint,
      outputMint: args.outputMint,
      triggerMint: args.order.kind === 'limit' ? (args.order.triggerMint ?? args.inputMint) : args.inputMint,
      userPubkey: args.userPubkey,
      ...(args.order.kind === 'oco'
        ? { orderType: 'oco', slPriceUsd: args.order.slPriceUsd, tpPriceUsd: args.order.tpPriceUsd }
        : args.order.kind === 'limit'
          ? {
              orderType: 'single',
              triggerCondition: args.order.condition,
              triggerPriceUsd: args.order.triggerPriceUsd,
            }
          : { orderType: 'single', trailingBps: args.order.trailingBps, triggerCondition: 'below' }),
    },
    token,
  })

export const startCancel = (token: string, orderId: string) =>
  call<{ id: string; transaction: string; requestId: string }>(`/orders/price/cancel/${encodeURIComponent(orderId)}`, {
    method: 'POST',
    token,
  })

export const confirmCancel = (token: string, orderId: string, signedTransaction: string, cancelRequestId: string) =>
  call<{ id: string; txSignature: string }>(`/orders/price/confirm-cancel/${encodeURIComponent(orderId)}`, {
    body: { cancelRequestId, signedTransaction },
    token,
  })

export interface TriggerOrder {
  id: string
  orderType: string
  orderState: string
  inputMint: string
  outputMint: string
  triggerPriceUsd: number | string | null
  trailingBps?: number | null
  expiresAt: string | number
  createdAt: string
}

export const activeOrders = (token: string) =>
  call<{ orders: TriggerOrder[] }>('/orders/history?state=active&limit=100&sort=created_at&dir=desc', { token })
