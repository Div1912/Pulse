import { Hono } from 'hono'

import type { NewsItem, NewsResponse, NewsTab } from '../api-types'
import { fail } from '../http'
import { mergeNewsItems, parseRssNews } from '../rules/news'

const NEWS_TTL_MS = 5 * 60_000
const FETCH_TIMEOUT_MS = 6_000

const SOURCES: readonly { category: 'solana' | 'markets'; source: string; url: string }[] = [
  { category: 'solana', source: 'Cointelegraph', url: 'https://cointelegraph.com/rss/tag/solana' },
  { category: 'markets', source: 'Cointelegraph', url: 'https://cointelegraph.com/rss' },
  { category: 'markets', source: 'Decrypt', url: 'https://decrypt.co/feed' },
]

let cached: { at: number; items: NewsItem[]; updatedAt: string } | null = null
let inflight: Promise<{ items: NewsItem[]; updatedAt: string } | null> | null = null

async function fetchOneFeed(entry: (typeof SOURCES)[number]): Promise<NewsItem[]> {
  const response = await fetch(entry.url, {
    headers: { 'user-agent': 'Pulse/1.0 (+https://pulse.app)' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`RSS ${response.status} from ${entry.url}`)
  const xml = await response.text()
  return parseRssNews(xml, entry.source, entry.category)
}

async function loadAllNews(): Promise<{ items: NewsItem[]; updatedAt: string } | null> {
  const now = Date.now()
  if (cached && now - cached.at < NEWS_TTL_MS) {
    return { items: cached.items, updatedAt: cached.updatedAt }
  }
  if (inflight) return inflight

  inflight = (async () => {
    try {
      const results = await Promise.allSettled(SOURCES.map((source) => fetchOneFeed(source)))
      const lists = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
      const items = mergeNewsItems(lists, 80)
      if (items.length > 0) {
        const updatedAt = new Date().toISOString()
        cached = { at: Date.now(), items, updatedAt }
        return { items, updatedAt }
      }
      return cached ? { items: cached.items, updatedAt: cached.updatedAt } : null
    } finally {
      inflight = null
    }
  })()

  return inflight
}

function parseTab(raw: string | undefined): NewsTab {
  if (raw === 'solana' || raw === 'markets') return raw
  return 'all'
}

export const news = new Hono()

news.get('/news', async (c) => {
  const tab = parseTab(c.req.query('tab'))
  const feed = await loadAllNews()
  if (!feed) return fail(c, 502, 'upstream_unavailable', 'Could not load crypto news right now.')

  const items = (tab === 'all' ? feed.items : feed.items.filter((item) => item.category === tab)).slice(0, 15)
  const body: NewsResponse = { items, tab, updatedAt: feed.updatedAt }
  return c.json(body)
})
