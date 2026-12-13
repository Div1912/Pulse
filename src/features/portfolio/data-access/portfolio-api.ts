import { api } from '@/shared/api/client'
import type { PortfolioResponse } from '@/shared/api/types'

export const fetchPortfolio = (address: string) => api<PortfolioResponse>(`/portfolio/${address}`)
