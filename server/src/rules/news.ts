import type { NewsItem } from '../api-types'

const SOLANA_HINT =
  /\b(solana|sol|jupiter|jup|jito|phantom|seeker|skr|raydium|orca|pump\.fun|drift|kamino|phoenix|meteora|bonk|wif)\b/i

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
}

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (full, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? full)
}

function cleanText(raw: string): string {
  return decodeXmlEntities(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanArticleUrl(raw: string): string | null {
  const decoded = decodeXmlEntities(raw).trim()
  try {
    const parsed = new URL(decoded)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    for (const key of [...parsed.searchParams.keys()]) {
      if (key.startsWith('utm_')) parsed.searchParams.delete(key)
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function cleanImageUrl(raw: string | undefined): string | null {
  if (!raw) return null
  const decoded = decodeXmlEntities(raw).trim()
  try {
    const parsed = new URL(decoded)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}

function extractTag(block: string, tag: string): string | null {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'))
  return match?.[1] ?? null
}

function extractThumbnail(block: string): string | null {
  const media = block.match(/<(?:media:content|enclosure)\b[^>]*\burl=["']([^"']+)["'][^>]*>/i)
  if (media?.[1]) {
    const ok = cleanImageUrl(media[1])
    if (ok) return ok
  }
  const desc = extractTag(block, 'description')
  if (desc) {
    const decoded = decodeXmlEntities(desc)
    const img = decoded.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i)
    if (img?.[1]) {
      const ok = cleanImageUrl(img[1])
      if (ok) return ok
    }
  }
  return null
}

/** Parse RSS 2.0 XML into normalized `NewsItem[]` with clean titles, URLs, and ISO dates. */
export function parseRssNews(xml: string, source: string, defaultCategory: 'solana' | 'markets'): NewsItem[] {
  const items: NewsItem[] = []
  const matches = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)

  for (const m of matches) {
    const block = m[1]
    if (!block) continue
    const rawTitle = extractTag(block, 'title')
    const rawLink = extractTag(block, 'link')
    if (!rawTitle || !rawLink) continue

    const title = cleanText(rawTitle)
    const url = cleanArticleUrl(rawLink)
    if (!title || !url) continue

    const rawDate = extractTag(block, 'pubDate') ?? extractTag(block, 'atom:updated')
    const ms = rawDate ? Date.parse(decodeXmlEntities(rawDate).trim()) : NaN
    if (!Number.isFinite(ms)) continue

    const category: 'solana' | 'markets' =
      defaultCategory === 'solana' || SOLANA_HINT.test(title) ? 'solana' : 'markets'

    items.push({
      category,
      id: url,
      imageUrl: extractThumbnail(block),
      publishedAt: new Date(ms).toISOString(),
      source,
      title,
      url,
    })
  }

  return items
}

/** Deduplicate by normalized URL and title, then sort newest-first. */
export function mergeNewsItems(lists: NewsItem[][], limit = 30): NewsItem[] {
  const byUrl = new Map<string, NewsItem>()
  const seenTitles = new Set<string>()

  const flat = lists.flat().sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  const out: NewsItem[] = []

  for (const item of flat) {
    if (byUrl.has(item.url)) continue
    const titleKey = item.title.toLowerCase()
    if (seenTitles.has(titleKey)) continue
    byUrl.set(item.url, item)
    seenTitles.add(titleKey)
    out.push(item)
    if (out.length >= limit) break
  }

  return out
}
