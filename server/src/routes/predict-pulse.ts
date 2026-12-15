import { address } from '@solana/kit'
import { Hono } from 'hono'

import type { PulseMarketsResponse, PulsePositionsResponse } from '../api-types'
import { fail } from '../http'
import { marketView, positionView } from '../rules/pulse-markets'
import { logActivity } from '../services/activity-store'
import {
  fetchConfig,
  fetchMarkets,
  fetchPositions,
  isPulseMarketsConfigured,
  mintDecimals,
  placeStakeIx,
  pulseMarketsEnv,
  PulseMarketsError,
  sendSigned,
  settleIx,
  unsignedTransaction,
} from '../services/pulse-markets/client'
import { claimDevnetFaucet, devnetBalance } from '../services/pulse-markets/faucet'
import { metaOf } from '../services/pulse-markets/meta-store'
import { notifyTransaction } from '../services/tx-notify'
import { walletFromRequest } from './auth'

export const predictPulse = new Hono()

const now = () => Math.floor(Date.now() / 1000)

interface PendingPulseAction {
  amountUsd: number | null
  at: number
  kind: 'stake' | 'claim'
  label: string
  marketId: string
  question: string
  settleKind?: 'claim' | 'refund'
}

const pendingPulse = new Map<string, PendingPulseAction>()

function rememberPending(wallet: string, action: PendingPulseAction) {
  const cutoff = Date.now() - 5 * 60_000
  for (const [k, v] of pendingPulse) if (v.at < cutoff) pendingPulse.delete(k)
  pendingPulse.set(wallet, action)
}

const problem = (c: Parameters<typeof fail>[0], error: unknown) => {
  if (error instanceof PulseMarketsError) {
    return fail(
      c,
      error.status === 503 || error.status === 400 || error.status === 409 || error.status === 429 ? error.status : 502,
      error.code,
      error.message,
    )
  }
  console.error('pulse markets', error)
  return fail(c, 502, 'upstream', 'Pulse markets are not reachable right now.')
}

async function setup() {
  const config = await fetchConfig()
  if (!config) throw new PulseMarketsError(503, 'not_deployed', 'Pulse Exclusive markets are not live yet.')
  return { config, decimals: await mintDecimals(address(config.stakeMint)) }
}

/** Markets newest first, hiding any whose stored words do not match the on-chain hash. */
predictPulse.get('/predict/pulse/markets', async (c) => {
  const cluster = pulseMarketsEnv().cluster
  if (!isPulseMarketsConfigured()) {
    const body: PulseMarketsResponse = { cluster, live: false, markets: [] }
    return c.json(body)
  }
  try {
    const { decimals } = await setup()
    const markets = (await fetchMarkets())
      .sort((a, b) => Number(b.id - a.id))
      .map((m) => marketView(m, metaOf(m.id), decimals, now()))
      .filter((m) => m.verified)
    const body: PulseMarketsResponse = { cluster, live: true, markets }
    return c.json(body)
  } catch (error) {
    return problem(c, error)
  }
})

predictPulse.get('/predict/pulse/balance', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  if (!isPulseMarketsConfigured()) return fail(c, 503, 'not_deployed', 'Pulse Exclusive markets are not live yet.')
  try {
    return c.json(await devnetBalance(wallet))
  } catch (error) {
    return problem(c, error)
  }
})

predictPulse.post('/predict/pulse/faucet', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  if (!isPulseMarketsConfigured()) return fail(c, 503, 'not_deployed', 'Pulse Exclusive markets are not live yet.')
  try {
    const res = await claimDevnetFaucet(wallet)
    logActivity({
      at: Date.now(),
      cluster: 'devnet',
      feeSol: 0,
      kind: 'faucet',
      ok: true,
      signature: res.signature,
      subtitle: 'Pulse Devnet Faucet · Free Test USDC + Gas',
      title: `Received $${res.mintedUsd} Test USDC`,
      tokenAmount: `+${res.mintedUsd} Test USDC`,
      usd: res.mintedUsd,
      wallet,
    })
    notifyTransaction({
      caption: `+$${res.mintedUsd} Test USDC minted on Solana Devnet · ready to stake`,
      cluster: 'devnet',
      mint: 'PREDICT',
      screen: 'predict',
      signature: res.signature,
      symbol: 'USDC',
      title: `Received $${res.mintedUsd} Test USDC`,
      wallet,
    })
    return c.json(res)
  } catch (error) {
    return problem(c, error)
  }
})

predictPulse.get('/predict/pulse/positions', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  if (!isPulseMarketsConfigured()) return c.json({ positions: [] } satisfies PulsePositionsResponse)
  try {
    const { decimals } = await setup()
    const [positions, markets] = await Promise.all([fetchPositions(wallet), fetchMarkets()])
    const byAddress = new Map(markets.map((m) => [m.address, m]))
    const body: PulsePositionsResponse = {
      positions: positions.flatMap((p) => {
        const m = byAddress.get(p.market)
        return m ? [positionView(p, m, metaOf(m.id), decimals)] : []
      }),
    }
    return c.json(body)
  } catch (error) {
    return problem(c, error)
  }
})

const parseId = (v: unknown) => (typeof v === 'string' && /^\d{1,19}$/.test(v) ? BigInt(v) : null)

/** Builds an unsigned stake transaction for the signed-in wallet; the phone signs it and sends it back to /send. */
predictPulse.post('/predict/pulse/stake', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const id = parseId(body?.marketId)
  const outcome = typeof body?.outcome === 'number' ? body.outcome : -1
  const amountUsd = typeof body?.amountUsd === 'number' ? body.amountUsd : Number.NaN
  if (id === null || !Number.isInteger(outcome) || !(amountUsd > 0)) {
    return fail(c, 400, 'bad_request', 'Choose an outcome and an amount.')
  }
  try {
    const { config, decimals } = await setup()
    if (config.paused) return fail(c, 409, 'paused', 'Pulse markets are paused right now.')
    const market = (await fetchMarkets()).find((m) => m.id === id)
    if (!market) return fail(c, 404, 'no_market', 'This market was not found.')
    if (market.status !== 'open' || now() >= market.lockTs) return fail(c, 409, 'closed', 'Staking has closed.')
    if (outcome >= market.outcomes) return fail(c, 400, 'bad_outcome', 'Choose an outcome.')
    const amount = BigInt(Math.floor(amountUsd * 10 ** decimals))
    if (amount < config.minStake || amount > config.maxStake) {
      const min = Number(config.minStake) / 10 ** decimals
      const max = Number(config.maxStake) / 10 ** decimals
      return fail(c, 422, 'bad_amount', `Stake between $${min} and $${max}.`)
    }
    if (pulseMarketsEnv().cluster === 'devnet') {
      const bal = await devnetBalance(wallet).catch(() => null)
      if (bal && bal.testUsdc + 0.0001 < amountUsd) {
        return fail(
          c,
          422,
          'insufficient_test_usdc',
          `You have $${bal.testUsdc.toFixed(2)} Test USDC. Tap "Get $100 free Test USDC" first.`,
        )
      }
      if (bal && bal.devnetSol < 0.003) {
        return fail(
          c,
          422,
          'insufficient_devnet_sol',
          'Need a little Devnet SOL for gas. Tap "Get $100 free Test USDC" — it tops up Devnet SOL too!',
        )
      }
    }
    const ix = await placeStakeIx({
      amount,
      marketId: id,
      mint: address(config.stakeMint),
      outcome,
      user: address(wallet),
    })
    const meta = metaOf(id)
    rememberPending(wallet, {
      amountUsd,
      at: Date.now(),
      kind: 'stake',
      label: meta?.outcomes[outcome] ?? `Outcome ${outcome + 1}`,
      marketId: id.toString(),
      question: meta?.question ?? `Market #${id.toString()}`,
    })
    return c.json({ transaction: await unsignedTransaction(address(wallet), [ix]) })
  } catch (error) {
    return problem(c, error)
  }
})

/** Claim a win or a refund for one position. */
predictPulse.post('/predict/pulse/settle', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const id = parseId(body?.marketId)
  const outcome = typeof body?.outcome === 'number' ? body.outcome : -1
  if (id === null || !Number.isInteger(outcome) || outcome < 0) return fail(c, 400, 'bad_request', 'Choose a position.')
  try {
    const { config } = await setup()
    const market = (await fetchMarkets()).find((m) => m.id === id)
    if (!market) return fail(c, 404, 'no_market', 'This market was not found.')
    const kind = market.status === 'voided' ? 'refund' : market.status === 'resolved' ? 'claim' : null
    if (!kind) return fail(c, 409, 'not_settled', 'This market has not settled yet.')
    if (kind === 'claim' && market.winner !== outcome) return fail(c, 409, 'not_winner', 'This position did not win.')
    const ix = await settleIx({ kind, marketId: id, mint: address(config.stakeMint), outcome, user: address(wallet) })
    const meta = metaOf(id)
    rememberPending(wallet, {
      amountUsd: null,
      at: Date.now(),
      kind: 'claim',
      label: meta?.outcomes[outcome] ?? `Outcome ${outcome + 1}`,
      marketId: id.toString(),
      question: meta?.question ?? `Market #${id.toString()}`,
      settleKind: kind,
    })
    return c.json({ kind, transaction: await unsignedTransaction(address(wallet), [ix]) })
  } catch (error) {
    return problem(c, error)
  }
})

predictPulse.post('/predict/pulse/send', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  const body = (await c.req.json().catch(() => null)) as { transaction?: unknown } | null
  if (typeof body?.transaction !== 'string' || body.transaction.length > 3000) {
    return fail(c, 400, 'bad_request', 'Missing transaction.')
  }
  try {
    const signature = await sendSigned(body.transaction, wallet)
    const pending = pendingPulse.get(wallet)
    pendingPulse.delete(wallet)
    const cluster = pulseMarketsEnv().cluster
    if (pending) {
      const isStake = pending.kind === 'stake'
      const amtStr = pending.amountUsd !== null ? `$${pending.amountUsd.toFixed(2).replace(/\.00$/, '')}` : ''
      const title = isStake
        ? `Staked ${amtStr} on ${pending.label}`
        : pending.settleKind === 'refund'
          ? `Refund claimed · ${pending.label}`
          : `Payout claimed · ${pending.label}`
      const subtitle = `${pending.question} · Pulse Exclusive (${cluster === 'devnet' ? 'Devnet' : 'Mainnet'})`
      logActivity({
        at: Date.now(),
        cluster,
        feeSol: 0.000005,
        kind: pending.kind,
        ok: true,
        signature,
        subtitle,
        title,
        tokenAmount:
          isStake && pending.amountUsd !== null
            ? `−${pending.amountUsd.toFixed(2).replace(/\.00$/, '')} ${cluster === 'devnet' ? 'Test USDC' : 'USDC'}`
            : null,
        usd: pending.amountUsd,
        wallet,
      })
      notifyTransaction({
        caption: `${pending.question} · Confirmed on Solana ${cluster === 'devnet' ? 'Devnet' : 'Mainnet'} · Fee 0.000005 SOL`,
        cluster,
        mint: 'PREDICT',
        screen: 'predict',
        signature,
        symbol: 'USDC',
        title,
        wallet,
      })
    }
    return c.json({ signature })
  } catch (error) {
    if (error instanceof PulseMarketsError) return problem(c, error)
    console.error('pulse send', error)
    return fail(c, 422, 'send_failed', 'The network rejected the transaction. Check your balance and try again.')
  }
})
