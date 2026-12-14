import { describe, expect, it } from 'vitest'

import { decodeXmlEntities, mergeNewsItems, parseRssNews } from './news'

const SAMPLE_CT_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <item>
      <title>Hylo offers 10% bounty after $9.86M Solana exploit &#38; pool freeze</title>
      <pubDate>Sun, 13 Dec 2026 07:07:00 +0000</pubDate>
      <link><![CDATA[https://cointelegraph.com/news/hylo-bounty?utm_source=rss_feed&utm_medium=rss]]></link>
      <media:content url="https://cdn.example.com/hylo.jpg" type="image/jpeg" />
    </item>
    <item>
      <title>Bad url skipped</title>
      <pubDate>Sun, 13 Dec 2026 06:00:00 +0000</pubDate>
      <link>javascript:alert(1)</link>
    </item>
  </channel>
</rss>`

const SAMPLE_DECRYPT_RSS = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0">
  <channel>
    <item>
      <title>Jupiter &amp; Bitcoin ETF Flows Show Strong Week&#39;s Close</title>
      <link>https://decrypt.co/resources/flows</link>
      <pubDate>Sun, 13 Dec 2026 15:01:03 +0000</pubDate>
      <enclosure url="https://img.decrypt.co/cover.png" type="image/png" />
    </item>
    <item>
      <title>Hylo offers 10% bounty after $9.86M Solana exploit &amp; pool freeze</title>
      <link>https://cointelegraph.com/news/hylo-bounty</link>
      <pubDate>Sun, 13 Dec 2026 07:07:00 +0000</pubDate>
    </item>
  </channel>
</rss>`

describe('news RSS rules', () => {
  it('decodes named and numeric entities cleanly', () => {
    expect(decodeXmlEntities('<![CDATA[Solana&#39;s &amp; Bitcoin&#x27;s]]>')).toBe("Solana's & Bitcoin's")
  })

  it('parses RSS items, strips utm params, extracts thumbnails, and drops unsafe links', () => {
    const items = parseRssNews(SAMPLE_CT_RSS, 'Cointelegraph', 'solana')
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      category: 'solana',
      imageUrl: 'https://cdn.example.com/hylo.jpg',
      source: 'Cointelegraph',
      title: 'Hylo offers 10% bounty after $9.86M Solana exploit & pool freeze',
      url: 'https://cointelegraph.com/news/hylo-bounty',
    })
  })

  it('classifies Solana-related headlines from general feeds and deduplicates newest-first', () => {
    const ct = parseRssNews(SAMPLE_CT_RSS, 'Cointelegraph', 'solana')
    const dec = parseRssNews(SAMPLE_DECRYPT_RSS, 'Decrypt', 'markets')
    const merged = mergeNewsItems([ct, dec])
    expect(merged).toHaveLength(2)
    expect(merged[0]?.source).toBe('Decrypt')
    expect(merged[0]?.category).toBe('solana')
    expect(merged[0]?.imageUrl).toBe('https://img.decrypt.co/cover.png')
    expect(merged[1]?.url).toBe('https://cointelegraph.com/news/hylo-bounty')
  })
})
