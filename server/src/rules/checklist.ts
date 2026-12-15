import type { ChecklistItem } from '../api-types'
import type { SafetyInput } from './safety'
import type { VerifiedAssetProfile } from './verified-assets'

const usd = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${Math.round(n)}`

function authority(
  name: 'Mint authority' | 'Freeze authority',
  value: string | null,
  isMajor: boolean,
  verified: VerifiedAssetProfile | null,
  activeStatus: 'bad' | 'warn',
): ChecklistItem {
  const id = name.toLowerCase().replace(' ', '-')
  if (verified?.protocolMintControlled) {
    if (value === 'no') return { detail: 'Renounced (cannot be used)', id, status: 'ok', title: name }
    return {
      detail: name === 'Mint authority' ? verified.mintDetail : verified.freezeDetail,
      id,
      status: 'ok',
      title: name,
    }
  }
  if (isMajor) return { detail: 'Well-known token', id, status: 'ok', title: name }
  if (value === null || value === '' || value === 'unknown')
    return { detail: 'Not available', id, status: 'unknown', title: name }
  if (value === 'no') return { detail: 'Given up (cannot be used)', id, status: 'ok', title: name }
  return { detail: 'Still active', id, status: activeStatus, title: name }
}

/** Transparent checks behind every risk label, including explicit protocol-managed & WSOL context. */
export function buildChecklist(i: SafetyInput): ChecklistItem[] {
  const items: ChecklistItem[] = []
  const verified = i.verifiedAsset ?? null

  if (verified) {
    items.push({
      detail: verified.classificationLabel,
      id: 'asset-class',
      status: 'ok',
      title: 'Asset class',
    })
  }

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

  const top10Title = verified?.assetClass === 'native_wrapped' ? 'Top 10 WSOL accounts' : 'Top 10 holders'
  items.push(
    i.top10Pct === null
      ? { detail: 'Not available', id: 'top10', status: 'unknown', title: top10Title }
      : verified?.custodialConcentrationExpected
        ? {
            detail: `${Math.round(i.top10Pct)}% · ${verified.concentrationDetail}`,
            id: 'top10',
            status: 'ok',
            title: top10Title,
          }
        : {
            detail: `Hold ${Math.round(i.top10Pct)}%`,
            id: 'top10',
            status: i.top10Pct > 75 ? 'bad' : i.top10Pct >= 50 ? 'warn' : 'ok',
            title: top10Title,
          },
  )

  items.push(authority('Mint authority', i.mintAuthority, i.isMajor, verified, 'bad'))
  items.push(authority('Freeze authority', i.freezeAuthority, i.isMajor, verified, 'warn'))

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
