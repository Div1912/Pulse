import { Hono, type Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

import type { VersusRange } from '../api-types'
import { fail } from '../http'
import { logActivity } from '../services/activity-store'
import { waitForConfirmation } from '../services/jupiter-build'
import { sendSigned } from '../services/transfer-build'
import { notifyTransaction } from '../services/tx-notify'
import {
  buildLivePairTx,
  buildSubaccountSetup,
  liveMarkets,
  liveState,
  pairChart,
  previewLivePair,
  submitLivePairTx,
  VersusLiveError,
} from '../services/versus-live'
import { walletFromRequest } from './auth'

const RANGES = new Set<VersusRange>(['1h', '1d', '7d', '30d'])

export const versusLive = new Hono()

async function requireWallet(c: Context): Promise<string | null> {
  return walletFromRequest(c.req.header('authorization'))
}

function handleError(c: Context, error: unknown) {
  if (error instanceof VersusLiveError) {
    return fail(c, error.status as ContentfulStatusCode, error.code, error.message)
  }
  const msg = error instanceof Error ? error.message : 'Something went wrong.'
  return fail(c, 502, 'upstream_unavailable', msg)
}

versusLive.get('/versus/live/markets', async (c) => {
  try {
    return c.json(await liveMarkets())
  } catch (error) {
    return handleError(c, error)
  }
})

versusLive.get('/versus/live/chart', async (c) => {
  const longSym = c.req.query('long') ?? 'SOL'
  const shortSym = c.req.query('short') ?? 'ETH'
  const rawRange = (c.req.query('range') ?? '1d').toLowerCase() as VersusRange
  const range: VersusRange = RANGES.has(rawRange) ? rawRange : '1d'
  try {
    return c.json(await pairChart(longSym, shortSym, range))
  } catch (error) {
    return handleError(c, error)
  }
})

versusLive.get('/versus/live/state', async (c) => {
  const wallet = await requireWallet(c)
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in with your wallet to trade live Versus pairs.')
  try {
    return c.json(await liveState(wallet))
  } catch (error) {
    return handleError(c, error)
  }
})

versusLive.post('/versus/live/setup', async (c) => {
  const wallet = await requireWallet(c)
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in with your wallet first.')
  try {
    return c.json(await buildSubaccountSetup(wallet))
  } catch (error) {
    return handleError(c, error)
  }
})

versusLive.post('/versus/live/setup/submit', async (c) => {
  const wallet = await requireWallet(c)
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in with your wallet first.')
  const body = (await c.req.json().catch(() => null)) as { signedTransaction?: string } | null
  if (!body?.signedTransaction) return fail(c, 400, 'bad_request', 'Missing signed transaction.')
  try {
    const signature = await sendSigned(body.signedTransaction)
    await waitForConfirmation(signature)
    logActivity({
      at: Date.now(),
      cluster: 'mainnet',
      feeSol: 0.000005,
      kind: 'versus',
      ok: true,
      signature,
      subtitle: 'Initialized isolated Phoenix subaccounts #20 & #21',
      title: 'Enabled Versus subaccounts',
      tokenAmount: null,
      usd: null,
      wallet,
    })
    notifyTransaction({
      caption:
        'Your isolated Phoenix subaccounts #20 and #21 are ready on Solana Mainnet. You can now open atomic Versus pairs.',
      cluster: 'mainnet',
      mint: 'VERSUS',
      screen: 'versus',
      signature,
      symbol: 'USDC',
      title: 'Versus accounts enabled',
      wallet,
    })
    return c.json({ signature, solscanUrl: `https://solscan.io/tx/${signature}`, status: 'success' })
  } catch (error) {
    return handleError(c, error)
  }
})

versusLive.post('/versus/live/preview', async (c) => {
  const wallet = await requireWallet(c)
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in with your wallet first.')
  const b = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  if (!b) return fail(c, 400, 'bad_request', 'Invalid JSON body.')
  try {
    const slippageBps = typeof b.slippageBps === 'number' && Number.isFinite(b.slippageBps) ? b.slippageBps : 50
    const tightBoundTest = b.tightBoundTest === true
    if (b.operation === 'close') {
      return c.json({ quote: await previewLivePair(wallet, { operation: 'close', slippageBps, tightBoundTest }) })
    }
    if (b.operation !== 'open') return fail(c, 400, 'bad_request', 'Choose open or close.')
    if (typeof b.long !== 'string' || typeof b.short !== 'string') {
      return fail(c, 400, 'bad_market', 'Choose two Phoenix markets.')
    }
    const totalMarginUsd = typeof b.totalMarginUsd === 'number' ? b.totalMarginUsd : Number(b.totalMarginUsd)
    const leverage = typeof b.leverage === 'number' ? b.leverage : Number(b.leverage)
    const quote = await previewLivePair(wallet, {
      leverage,
      long: b.long,
      operation: 'open',
      short: b.short,
      slippageBps,
      tightBoundTest,
      totalMarginUsd,
    })
    return c.json({ quote })
  } catch (error) {
    return handleError(c, error)
  }
})

versusLive.post('/versus/live/build', async (c) => {
  const wallet = await requireWallet(c)
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in with your wallet first.')
  const b = (await c.req.json().catch(() => null)) as { quoteId?: string } | null
  if (!b?.quoteId || typeof b.quoteId !== 'string') return fail(c, 400, 'bad_quote', 'Preview the pair first.')
  try {
    return c.json(await buildLivePairTx(wallet, b.quoteId))
  } catch (error) {
    return handleError(c, error)
  }
})

versusLive.post('/versus/live/submit', async (c) => {
  const wallet = await requireWallet(c)
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in with your wallet first.')
  const b = (await c.req.json().catch(() => null)) as { requestId?: string; signedTransaction?: string } | null
  if (!b?.requestId || !b?.signedTransaction) {
    return fail(c, 400, 'bad_request', 'Missing requestId or signedTransaction.')
  }
  try {
    const receipt = await submitLivePairTx(wallet, b.requestId, b.signedTransaction)
    if (receipt.status === 'pass') {
      const longSym = receipt.longSymbol
      const shortSym = receipt.shortSymbol
      const isOpen = receipt.kind === 'open'
      const title = isOpen ? `Opened Long ${longSym} / Short ${shortSym}` : `Closed ${longSym} / ${shortSym} pair`
      const subtitle = `Versus Atomic Pair · Fee $${receipt.estimatedFeesUsd.toFixed(3)} · Solana Mainnet`
      logActivity({
        at: Date.now(),
        cluster: 'mainnet',
        feeSol: 0.000005,
        kind: 'versus',
        ok: true,
        signature: receipt.signature,
        subtitle,
        title,
        tokenAmount: null,
        usd: null,
        wallet,
      })
      notifyTransaction({
        caption: isOpen
          ? `Both Long ${longSym} and Short ${shortSym} legs filled atomically in one Solana transaction (est. fee $${receipt.estimatedFeesUsd.toFixed(3)}).`
          : `Both ${longSym} and ${shortSym} legs closed atomically in one transaction. Your margin has returned to your Phoenix account.`,
        cluster: 'mainnet',
        mint: 'VERSUS',
        screen: 'versus',
        signature: receipt.signature,
        symbol: longSym,
        title,
        wallet,
      })
    }
    return c.json({ receipt })
  } catch (error) {
    return handleError(c, error)
  }
})
