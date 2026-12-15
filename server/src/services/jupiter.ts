import { env } from '../env'

const BASE = 'https://api.jup.ag/swap/v2'

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

export class JupiterError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface JupiterOrder {
  transaction: string | null
  requestId: string
  outAmount: string
  router?: string
  transactionVersion?: string
  feeBps?: number
  gasless?: boolean
  rentFeeLamports?: number
  errorCode?: number
  errorMessage?: string
}

export interface JupiterExecute {
  status: 'Success' | 'Failed'
  signature?: string
  code?: number
  error?: string
  totalInputAmount?: string
  totalOutputAmount?: string
  outputAmountResult?: string
}

async function jup<T>(path: string, init?: RequestInit): Promise<T> {
  if (!env.jupiterKey) throw new JupiterError(503, 'Swaps are not set up on the server yet.')
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { accept: 'application/json', 'content-type': 'application/json', 'x-api-key': env.jupiterKey },
    signal: AbortSignal.timeout(15_000),
  })
  const body = (await response.json().catch(() => null)) as T | null
  if (!response.ok || body === null) throw new JupiterError(response.status, `Jupiter ${response.status}`)
  return body
}

/** Without a taker Jupiter returns only the quote (no transaction); Practice mode uses that. */
export const getOrder = (params: { amount: string; inputMint: string; outputMint: string; taker?: string }) => {
  const query = new URLSearchParams({
    amount: params.amount,
    inputMint: params.inputMint,
    outputMint: params.outputMint,
  })
  if (params.taker) query.set('taker', params.taker)
  return jup<JupiterOrder>(`/order?${query.toString()}`)
}

export const execute = (body: { requestId: string; signedTransaction: string }) =>
  jup<JupiterExecute>('/execute', { body: JSON.stringify(body), method: 'POST' })
