import type { ChecklistItem } from '../api-types'
import type { SafetyInput } from './safety'

const usd = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${Math.round(n)}`

function authority(name: string, value: string | null, isMajor: boolean, activeStatus: 'bad' | 'warn'): ChecklistItem {
  const id = name.toLowerCase().replace(' ', '-')
  if (isMajor) return { detail: 'Well-known token', id, status: 'ok', title: name }
  if (value === null || value === '' || value === 'unknown')
    return { detail: 'Not available', id, status: 'unknown', title: name }
  if (value === 'no') return { detail: 'Given up (cannot be used)', id, status: 'ok', title: name }
  return { detail: 'Still active', id, status: activeStatus, title: name }
}

/** The plain-words checks behind the label, in the same order the rules read them (PRODUCT §7.1). */
export function buildChecklist(i: SafetyInput): ChecklistItem[] {
  const items: ChecklistItem[] = []

  items.push(
    i.liquidityUsd === null
      ? { detail: 'Not available', id: 'liquidity', status: 'unknown', title: 'Liquidity' }
      : {
          detail: usd(i.liquidityUsd),
          id: 'liquidity',
          status: i.liquidityUsd < 10_000 ? 'bad' : i.liquidityUsd < 100_000 ? 'warn' : 'ok',
          title: 'Liquidity',
        },
  )

  items.push(
    i.liquidityChange1hPct === null
      ? { detail: 'Not enough history yet', id: 'liquidity-trend', status: 'unknown', title: 'Liquidity, last hour' }
      : {
          detail: `${i.liquidityChange1hPct >= 0 ? 'Up' : 'Down'} ${Math.round(Math.abs(i.liquidityChange1hPct))}%`,
          id: 'liquidity-trend',
          status: i.liquidityChange1hPct < -30 ? 'bad' : 'ok',
          title: 'Liquidity, last hour',
        },
  )

  items.push(
    i.top10Pct === null
      ? { detail: 'Not available', id: 'top10', status: 'unknown', title: 'Top 10 holders' }
      : {
          detail: `Hold ${Math.round(i.top10Pct)}%`,
          id: 'top10',
          status: i.top10Pct > 75 ? 'bad' : i.top10Pct >= 50 ? 'warn' : 'ok',
          title: 'Top 10 holders',
        },
  )

  items.push(authority('Mint authority', i.mintAuthority, i.isMajor, 'bad'))
  items.push(authority('Freeze authority', i.freezeAuthority, i.isMajor, 'warn'))

  items.push(
    i.gtScore === null
      ? { detail: 'Not available', id: 'score', status: 'unknown', title: 'CoinGecko score' }
      : {
          detail: `${Math.round(i.gtScore)} out of 100`,
          id: 'score',
          status: i.gtScore < 40 ? 'warn' : 'ok',
          title: 'CoinGecko score',
        },
  )

  if (i.createdAt === null) {
    items.push({ detail: 'Not available', id: 'age', status: 'unknown', title: 'Age' })
  } else {
    const hours = (i.now - Date.parse(i.createdAt)) / 3_600_000
    items.push({
      detail: hours < 24 ? `${Math.max(1, Math.round(hours))} h old` : `${Math.floor(hours / 24)} days old`,
      id: 'age',
      status: hours < 24 ? 'warn' : 'ok',
      title: 'Age',
    })
  }

  items.push(
    i.isHoneypot === true || i.isHoneypot === 'yes'
      ? { detail: 'Flagged', id: 'honeypot', status: 'bad', title: 'Honeypot check' }
      : i.isHoneypot === false || i.isHoneypot === 'no'
        ? { detail: 'Not flagged', id: 'honeypot', status: 'ok', title: 'Honeypot check' }
        : { detail: 'Not available', id: 'honeypot', status: 'unknown', title: 'Honeypot check' },
  )

  return items
}
