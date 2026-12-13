import type { SmartWallet } from '../api-types'

export interface TraderRow {
  address: string
  label: string | null
  realizedPnlUsd: number | null
  /** Token balance as text; > 0 means the wallet still holds the token. */
  balance: string | null
}

export interface TokenTraders {
  mint: string
  traders: TraderRow[]
}

/** Wallets ranked by total realized profit across the checked tokens. Only wallets with a net profit are kept. */
export function rankWallets(tokens: TokenTraders[], limit = 10): SmartWallet[] {
  const byWallet = new Map<string, SmartWallet>()
  for (const token of tokens) {
    for (const trader of token.traders) {
      if (trader.realizedPnlUsd === null) continue
      const entry = byWallet.get(trader.address) ?? {
        address: trader.address,
        label: trader.label,
        realizedPnlUsd: 0,
        tokensInProfit: 0,
        tokensTraded: 0,
      }
      entry.realizedPnlUsd += trader.realizedPnlUsd
      entry.tokensTraded += 1
      if (trader.realizedPnlUsd > 0) entry.tokensInProfit += 1
      entry.label ??= trader.label
      byWallet.set(trader.address, entry)
    }
  }
  return [...byWallet.values()]
    .filter((wallet) => wallet.realizedPnlUsd > 0)
    .sort((a, b) => b.realizedPnlUsd - a.realizedPnlUsd)
    .slice(0, limit)
}

/** For each token, how many of the ranked wallets still hold it. Tokens nobody holds are dropped. */
export function countHolders(tokens: TokenTraders[], ranked: SmartWallet[]): Map<string, number> {
  const smart = new Set(ranked.map((wallet) => wallet.address))
  const counts = new Map<string, number>()
  for (const token of tokens) {
    const holders = token.traders.filter(
      (trader) => smart.has(trader.address) && trader.balance !== null && Number(trader.balance) > 0,
    ).length
    if (holders > 0) counts.set(token.mint, holders)
  }
  return counts
}
