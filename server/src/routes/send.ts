import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'

import type { SendContact, SendQuote, SendResult } from '../api-types'
import { fail, upstreamDown } from '../http'
import { rawToDecimal } from '../rules/amount'
import { normalizeHandle } from '../rules/handle'
import { cleanPayExtras, lookAlikeOf, toRaw } from '../rules/transfer'
import { solPriceUsd, tokenPools } from '../services/coingecko/rest'
import { waitForConfirmation } from '../services/jupiter-build'
import { solBalanceLamports, tokenBalanceRaw } from '../services/solana-rpc'
import { num } from '../services/token-safety'
import {
  accountExists,
  ataOf,
  ATA_RENT_LAMPORTS,
  BASE_FEE_LAMPORTS,
  buildTransfer,
  mintInfo,
  PRIORITY_LAMPORTS,
  RENT_EXEMPT_MIN_LAMPORTS,
  sendSigned,
  SOL,
  type MintInfo,
} from '../services/transfer-build'
import { logTransfer, recipientsOf } from '../services/transfer-store'
import { notifyTransaction } from '../services/tx-notify'
import { findUser, walletOfHandle } from '../services/user-store'
import { walletFromRequest } from './auth'

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const LIFETIME_MS = 60_000

export const send = new Hono()

const pending = new Map<
  string,
  Omit<
    SendQuote,
    'requestId' | 'transaction' | 'networkFeeSol' | 'createsAccount' | 'firstTime' | 'lookAlike' | 'notes'
  > & {
    pay: boolean
  }
>()

/** `zack@pulse`, `zack` or a wallet address → the wallet. */
function resolve(to: string): { handle: string | null; wallet: string } | null {
  const text = to.trim()
  if (BASE58.test(text)) return { handle: findUser(text)?.handle ?? null, wallet: text }
  const name = normalizeHandle(text)
  const wallet = walletOfHandle(name)
  return wallet ? { handle: name, wallet } : null
}

async function priceOf(mint: string): Promise<{ priceUsd: number | null; symbol: string }> {
  try {
    if (mint === SOL) return { priceUsd: (await solPriceUsd()).value.solana?.usd ?? null, symbol: 'SOL' }
    const pools = await tokenPools(mint)
    const best = [...pools.value.data].sort(
      (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
    )[0]
    const symbol = pools.value.included?.find((t) => t.attributes.address === mint)?.attributes.symbol
    return { priceUsd: num(best?.attributes.base_token_price_usd), symbol: symbol ?? `${mint.slice(0, 4)}…` }
  } catch {
    return { priceUsd: null, symbol: mint === SOL ? 'SOL' : `${mint.slice(0, 4)}…` }
  }
}

/** Build a send for the signed-in wallet. The wallet then shows and signs it; Pulse never holds keys. */
send.post('/send/build', async (c) => {
  const from = await walletFromRequest(c.req.header('authorization'))
  if (!from) return fail(c, 401, 'unauthorized', 'Sign in to send.')
  const body = (await c.req.json().catch(() => null)) as {
    amount?: unknown
    memo?: unknown
    mint?: unknown
    pay?: unknown
    references?: unknown
    to?: unknown
  } | null
  const target = typeof body?.to === 'string' ? resolve(body.to) : null
  if (!target) return fail(c, 404, 'no_receiver', 'No wallet found for that name or address.')
  if (target.wallet === from) return fail(c, 400, 'self', 'That is your own wallet.')
  const mint = body?.mint === SOL || body?.mint === undefined ? SOL : typeof body.mint === 'string' ? body.mint : ''
  if (mint !== SOL && !BASE58.test(mint)) return fail(c, 400, 'bad_request', 'Choose a token to send.')
  const extras = cleanPayExtras(body?.references, body?.memo)
  if ('error' in extras) return fail(c, 400, 'bad_request', extras.error)

  try {
    let token: MintInfo | undefined
    if (mint !== SOL) {
      const info = await mintInfo(mint)
      if (!info) return fail(c, 400, 'bad_request', 'That is not a token Pulse can send.')
      if (info.transferHook)
        return fail(c, 422, 'unsupported', 'This token has custom transfer rules Pulse cannot send yet.')
      token = info
    }
    const decimals = token?.decimals ?? 9
    const raw = typeof body?.amount === 'string' ? toRaw(body.amount, decimals) : null
    if (raw === null) return fail(c, 400, 'bad_amount', `Enter an amount with at most ${decimals} decimals.`)

    const solBalance = await solBalanceLamports(from)
    let createsAccount = false
    if (token) {
      const balance = await tokenBalanceRaw(from, mint)
      if (balance < raw) return fail(c, 409, 'low_balance', 'You do not hold that much of this token.')
      createsAccount = !(await accountExists(await ataOf(target.wallet, mint, token.program)))
    }
    const feeLamports = BASE_FEE_LAMPORTS + PRIORITY_LAMPORTS + (createsAccount ? ATA_RENT_LAMPORTS : 0n)
    const needSol = (mint === SOL ? raw : 0n) + feeLamports
    if (solBalance < needSol) {
      return fail(
        c,
        409,
        'low_sol',
        mint === SOL
          ? 'Not enough SOL for this amount plus the network fee.'
          : `You need about ${(Number(feeLamports) / 1e9).toFixed(4)} SOL for the network fee.`,
      )
    }
    // The chain refuses a transaction that leaves a wallet with a little SOL but less than the account minimum.
    const minSol = (Number(RENT_EXEMPT_MIN_LAMPORTS) / 1e9).toFixed(5)
    const left = solBalance - needSol
    if (left > 0n && left < RENT_EXEMPT_MIN_LAMPORTS) {
      return fail(
        c,
        409,
        'low_sol',
        `This would leave your wallet with less than the ${minSol} SOL Solana keeps an account alive with. Send a little less, or leave at least ${minSol} SOL.`,
      )
    }
    // The first SOL into a brand-new wallet has to cover its minimum balance.
    if (mint === SOL && raw < RENT_EXEMPT_MIN_LAMPORTS && !(await accountExists(target.wallet))) {
      return fail(
        c,
        409,
        'too_small',
        `That wallet has never been used, so the first SOL sent to it must be at least ${minSol} SOL.`,
      )
    }

    const transaction = await buildTransfer({
      createAccount: createsAccount,
      from,
      memo: extras.memo,
      mint,
      raw,
      references: extras.references,
      to: target.wallet,
      token,
    })
    const { priceUsd, symbol } = await priceOf(mint)
    const amount = rawToDecimal(raw.toString(), decimals)
    const sentTo = recipientsOf(from).map((r) => r.to)
    const notes: string[] = []
    if (token?.transferFee) notes.push('This token takes a fee on every transfer, so the receiver gets a little less.')
    const requestId = randomUUID()
    const expiresAt = Date.now() + LIFETIME_MS
    const amountUsd = priceUsd === null ? null : priceUsd * (Number(raw) / 10 ** decimals)
    pending.set(requestId, {
      amount,
      amountUsd,
      expiresAt,
      from,
      memo: extras.memo,
      mint,
      pay: body?.pay === true,
      symbol,
      to: target.wallet,
      toHandle: target.handle,
    })
    return c.json({
      amount,
      amountUsd,
      createsAccount,
      expiresAt,
      firstTime: !sentTo.includes(target.wallet),
      from,
      lookAlike: lookAlikeOf(target.wallet, sentTo),
      memo: extras.memo,
      mint,
      networkFeeSol: Number(feeLamports) / 1e9,
      notes,
      requestId,
      symbol,
      to: target.wallet,
      toHandle: target.handle,
      transaction,
    } satisfies SendQuote)
  } catch (error) {
    console.error('send build failed', error)
    return upstreamDown(c)
  }
})

/** Send the signed transfer and wait for the chain. */
send.post('/send/submit', async (c) => {
  const from = await walletFromRequest(c.req.header('authorization'))
  if (!from) return fail(c, 401, 'unauthorized', 'Sign in to send.')
  const body = (await c.req.json().catch(() => null)) as { requestId?: unknown; signedTransaction?: unknown } | null
  const id = typeof body?.requestId === 'string' ? body.requestId : ''
  const quote = pending.get(id)
  if (!quote || quote.from !== from || typeof body?.signedTransaction !== 'string') {
    return fail(c, 404, 'quote_gone', 'This send expired. Start again.')
  }
  pending.delete(id)
  try {
    const signature = await sendSigned(body.signedTransaction)
    const landed = await waitForConfirmation(signature)
    if (landed === true) {
      logTransfer({
        amount: quote.amount,
        at: Date.now(),
        from,
        memo: quote.memo,
        mint: quote.mint,
        pay: quote.pay,
        signature,
        symbol: quote.symbol,
        to: quote.to,
        usd: quote.amountUsd,
      })
      const usdText = quote.amountUsd !== null && quote.amountUsd > 0 ? ` ($${quote.amountUsd.toFixed(2)})` : ''
      const toLabel = quote.toHandle ? `${quote.toHandle}@pulse` : `${quote.to.slice(0, 4)}…${quote.to.slice(-4)}`
      const fromHandle = findUser(from)?.handle
      const fromLabel = fromHandle ? `${fromHandle}@pulse` : `${from.slice(0, 4)}…${from.slice(-4)}`
      notifyTransaction({
        caption: `Sent to ${toLabel}${usdText} · confirmed on Solana`,
        mint: quote.mint,
        screen: 'portfolio',
        signature,
        symbol: quote.symbol,
        title: `Sent ${quote.amount} ${quote.symbol}`,
        wallet: from,
      })
      if (findUser(quote.to)) {
        notifyTransaction({
          caption: `From ${fromLabel}${usdText} · now in your Pulse Portfolio`,
          mint: quote.mint,
          screen: 'portfolio',
          signature,
          symbol: quote.symbol,
          title: `Received ${quote.amount} ${quote.symbol}`,
          wallet: quote.to,
        })
      }
    }
    return c.json({
      message:
        landed === true
          ? null
          : landed === false
            ? 'The network refused this send. Nothing left your wallet except possibly the fee.'
            : 'Sent, but not confirmed yet. Check the transaction before sending again.',
      signature,
      status: landed === true ? 'success' : landed === false ? 'failed' : 'unknown',
    } satisfies SendResult)
  } catch (error) {
    console.error('send submit failed', error)
    const why = error instanceof Error ? error.message : ''
    if (/blockhash/i.test(why)) {
      return fail(
        c,
        502,
        'send_failed',
        'The wallet took too long and the send went stale. Nothing was sent; try again.',
      )
    }
    if (/rent|insufficient/i.test(why)) {
      return fail(
        c,
        502,
        'send_failed',
        'The network refused it: not enough SOL left after the amount, fee and the minimum balance. Nothing was sent.',
      )
    }
    return fail(c, 502, 'send_failed', 'Could not send. Nothing was sent; try again.')
  }
})

/** People you sent to through Pulse, most recent first. */
send.get('/send/contacts', async (c) => {
  const from = await walletFromRequest(c.req.header('authorization'))
  if (!from) return fail(c, 401, 'unauthorized', 'Sign in to send.')
  const contacts: SendContact[] = recipientsOf(from)
    .slice(0, 8)
    .map((r) => ({ handle: findUser(r.to)?.handle ?? null, lastAt: r.lastAt, wallet: r.to }))
  return c.json({ contacts })
})
