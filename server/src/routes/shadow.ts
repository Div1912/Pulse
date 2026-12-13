import { Hono } from 'hono'

import type { ShadowReport, ShadowResponse } from '../api-types'
import { fail } from '../http'
import { LIMIT_WINDOW_MS, adviseShadow, scoreShadow } from '../rules/shadow'
import { shadowsOf } from '../services/shadow-store'
import { walletFromRequest } from './auth'

export const shadow = new Hono()

/** Your Shadow Swap reports, newest first, and advice once enough trades are scored. */
shadow.get('/shadow', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to see your Shadow Swap reports.')

  const scored = shadowsOf(wallet).map((r) => ({ r, s: scoreShadow(r) }))
  const advice = adviseShadow(scored.map((x) => x.s))
  const reports: ShadowReport[] = scored
    .map(({ r, s }) => {
      return {
        arrivalPriceUsd: r.arrivalPrice,
        at: r.at,
        best: s.best,
        done: s.done,
        id: r.id,
        limit: { costUsd: s.limit.cost, status: s.limit.status },
        limitPriceUsd: r.limitPrice,
        marketCostUsd: s.market,
        mint: r.mint,
        readyAt: r.at + LIMIT_WINDOW_MS + 3 * 60_000,
        savingUsd: s.saving,
        side: r.side,
        signature: r.signature,
        split: { costUsd: s.split.cost, status: s.split.status },
        symbol: r.symbol,
        usd: r.usd,
      }
    })
    .reverse()
    .slice(0, 50)

  return c.json({
    limitFillPct: advice.limitFillPct,
    medianSavingUsd: advice.medianSaving,
    method: advice.method,
    needed: advice.needed,
    reports,
    scored: advice.scored,
  } satisfies ShadowResponse)
})
