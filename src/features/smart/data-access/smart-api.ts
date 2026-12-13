import { api } from '@/shared/api/client'
import type { FollowsResponse, SmartMoneyResponse, WalletProfile } from '@/shared/api/types'

export const fetchSmartMoney = () => api<SmartMoneyResponse>('/smart-money', { timeoutMs: 30_000 })
export const fetchFollows = (token: string) => api<FollowsResponse>('/follows', { token })
export const followWallet = (token: string, wallet: string) =>
  api<FollowsResponse>('/follows', { body: { wallet }, method: 'POST', token })
export const unfollowWallet = (token: string, wallet: string) =>
  api<FollowsResponse>(`/follows/${wallet}`, { method: 'DELETE', token })
export const fetchWalletProfile = (address: string) => api<WalletProfile>(`/wallets/${address}`, { timeoutMs: 30_000 })
