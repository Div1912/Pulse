import type { TokenLinks } from '../api-types'

const HANDLE_RE = /^[A-Za-z0-9_.-]{1,64}$/

/** Sanitizes an arbitrary external URL to strict https:// with a valid hostname (no credentials or IP literals). */
export function sanitizeExternalUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const u = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`)
    if (u.protocol !== 'https:') return null
    if (u.username || u.password) return null
    if (!u.hostname || !u.hostname.includes('.') || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) return null
    return u.toString()
  } catch {
    return null
  }
}

export function sanitizeSocialHandle(
  raw: string | null | undefined,
  base: 'https://x.com/' | 'https://t.me/',
): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    const safe = sanitizeExternalUrl(trimmed)
    if (!safe) return null
    const host = new URL(safe).hostname.toLowerCase()
    if (base === 'https://x.com/' && (host === 'x.com' || host === 'twitter.com' || host.endsWith('.x.com'))) {
      return safe
    }
    if (base === 'https://t.me/' && (host === 't.me' || host === 'telegram.me' || host === 'telegram.dog')) {
      return safe
    }
    return null
  }
  const handle = trimmed.replace(/^@+/, '')
  if (!HANDLE_RE.test(handle)) return null
  return `${base}${handle}`
}

/** Builds allow-listed token links (R4). Missing socials are null so UI hides them cleanly. */
export function buildTokenLinks(
  mint: string,
  attrs?: {
    websites?: string[] | null
    twitter_handle?: string | null
    telegram_handle?: string | null
  } | null,
): TokenLinks {
  const firstWebsite = Array.isArray(attrs?.websites)
    ? (attrs.websites.map((w) => sanitizeExternalUrl(w)).find((u): u is string => u !== null) ?? null)
    : null
  return {
    dexscreener: `https://dexscreener.com/solana/${encodeURIComponent(mint)}`,
    solscan: `https://solscan.io/token/${encodeURIComponent(mint)}`,
    telegram: sanitizeSocialHandle(attrs?.telegram_handle, 'https://t.me/'),
    twitter: sanitizeSocialHandle(attrs?.twitter_handle, 'https://x.com/'),
    website: firstWebsite,
  }
}
