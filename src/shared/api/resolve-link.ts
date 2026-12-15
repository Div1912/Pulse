import { api } from '@/shared/api/client'
import type { ResolveLinkResponse } from '@/shared/api/types'

const LINK_HINT =
  /(https?:\/\/|dexscreener\.com|birdeye\.so|pump\.fun|jup\.ag|solscan\.io|geckoterminal\.com|gmgn\.ai|axiom\.trade|tinyastro\.io|bullx\.io|raydium\.io)/i

export function looksLikeSolanaLink(input: string): boolean {
  return LINK_HINT.test(input.trim())
}

export const resolveSolanaLink = (input: string) =>
  api<ResolveLinkResponse>('/resolve', { body: { input }, method: 'POST', timeoutMs: 12_000 })
