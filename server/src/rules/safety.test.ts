import { describe, expect, it } from 'vitest'

import { evaluateSafety, type SafetyInput } from './safety'
import { getVerifiedAsset } from './verified-assets'

const now = Date.parse('2026-12-13T12:00:00Z')
const base: SafetyInput = {
  createdAt: '2026-11-01T00:00:00Z',
  dataAgeMs: 10_000,
  freezeAuthority: 'no',
  gtScore: 82,
  isHoneypot: false,
  isMajor: false,
  liquidityChange1hPct: null,
  liquidityUsd: 500_000,
  mintAuthority: 'no',
  now,
  top10Pct: 30,
}
const run = (over: Partial<SafetyInput>) => evaluateSafety({ ...base, ...over })

describe('safety label (PRODUCT §7.1)', () => {
  it('is Safe when nothing matches and data is complete', () => {
    expect(run({})).toEqual({ label: 'safe', reason: null, score: 82 })
  })

  it.each([
    ['honeypot true', { isHoneypot: true }, 'Flagged as a honeypot'],
    ['honeypot "yes"', { isHoneypot: 'yes' }, 'Flagged as a honeypot'],
    ['liquidity < $10k', { liquidityUsd: 9_000 }, 'Liquidity only $9k'],
    ['liquidity down > 30%', { liquidityChange1hPct: -35 }, 'Liquidity down 35% in 1 h'],
    ['top 10 > 75%', { top10Pct: 80 }, 'Top 10 hold 80%'],
    ['mint authority active', { mintAuthority: 'yes' }, 'Mint authority still active'],
  ])('is Danger: %s', (_name, over, reason) => {
    expect(run(over)).toMatchObject({ label: 'danger', reason })
  })

  it.each([
    ['liquidity $10k–$100k', { liquidityUsd: 50_000 }, 'Low liquidity ($50k)'],
    ['top 10 hold 50–75%', { top10Pct: 58 }, 'Top 10 hold 58%'],
    ['freeze authority present', { freezeAuthority: 'yes' }, 'Freeze authority present'],
    ['gt_score < 40', { gtScore: 30 }, 'Low CoinGecko score (30)'],
    ['younger than 24 h', { createdAt: '2026-12-13T01:00:00Z' }, 'Token is less than 24 h old'],
  ])('is Risky: %s', (_name, over, reason) => {
    expect(run(over)).toMatchObject({ label: 'risky', reason })
  })

  it('Danger wins over Risky', () => {
    expect(run({ liquidityUsd: 5_000, top10Pct: 60 }).label).toBe('danger')
  })

  it('boundaries: exactly $10k and $100k liquidity are not Danger / Risky', () => {
    expect(run({ liquidityUsd: 10_000 }).label).toBe('risky')
    expect(run({ liquidityUsd: 100_000 }).label).toBe('safe')
    expect(run({ top10Pct: 75 }).label).toBe('risky')
    expect(run({ top10Pct: 50 }).label).toBe('risky')
    expect(run({ liquidityChange1hPct: -30 }).label).toBe('safe')
  })

  it('skips the 1 h liquidity check when there is no history (D-05)', () => {
    expect(run({ liquidityChange1hPct: null }).label).toBe('safe')
  })

  it('treats an unknown honeypot value as no flag (D-33)', () => {
    expect(run({ isHoneypot: 'unknown' }).label).toBe('safe')
  })

  it('majors skip authority checks (D-06)', () => {
    expect(run({ freezeAuthority: 'yes', isMajor: true, mintAuthority: 'yes' }).label).toBe('safe')
    expect(run({ freezeAuthority: null, isMajor: true, mintAuthority: null }).label).toBe('safe')
  })

  it('is Unknown, never Safe, when required data is missing', () => {
    for (const over of [
      { liquidityUsd: null },
      { top10Pct: null },
      { gtScore: null },
      { createdAt: null },
      { mintAuthority: null },
      { freezeAuthority: 'unknown' },
    ] as Partial<SafetyInput>[]) {
      expect(run(over).label).toBe('unknown')
    }
  })

  it('is Unknown when data is older than 5 minutes', () => {
    expect(run({ dataAgeMs: 6 * 60 * 1000 }).label).toBe('unknown')
  })

  it('still warns on stale data when a Danger/Risky condition matches', () => {
    expect(run({ dataAgeMs: 6 * 60 * 1000, top10Pct: 80 }).label).toBe('danger')
  })

  it('does not falsely classify verified wrapped, staked, or native WSOL assets as Danger', () => {
    const wbtc = getVerifiedAsset('3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh')
    const weth = getVerifiedAsset('7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs')
    const jupsol = getVerifiedAsset('jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v')
    const wsol = getVerifiedAsset('So11111111111111111111111111111111111111112')

    expect(wbtc).not.toBeNull()
    expect(weth).not.toBeNull()
    expect(jupsol).not.toBeNull()
    expect(wsol).not.toBeNull()

    for (const verifiedAsset of [wbtc, weth, jupsol, wsol]) {
      expect(
        run({
          freezeAuthority: 'yes',
          isMajor: true,
          mintAuthority: 'yes',
          top10Pct: 86,
          verifiedAsset,
        }),
      ).toMatchObject({ label: 'safe', reason: null })
    }

    // Severe liquidity collapse still triggers Danger even on verified assets.
    expect(run({ liquidityUsd: 4_000, verifiedAsset: wbtc }).label).toBe('danger')
  })
})
