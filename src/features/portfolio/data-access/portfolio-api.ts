import { api } from '@/shared/api/client'
import type { PortfolioResponse } from '@/shared/api/types'

/** The token lets the server include Pulse positions, which only the wallet's own session may see. */
export const fetchPortfolio = (address: string, token?: string | null) =>
  api<PortfolioResponse>(`/portfolio/${address}`, { token })
