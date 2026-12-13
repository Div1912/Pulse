import { creditState, type CreditLevel, type CreditState, type KeyUsage } from '../../rules/credit'
import { env } from '../../env'

const EVERY_MS = 15 * 60_000

let last: (CreditState & { checkedAt: string }) | null = null
const listeners: ((level: CreditLevel) => void)[] = []

/** The last /key reading (no key or account details, only the plan name and how much is used). */
export const creditNow = () => last

/** Called with the level after every check, so streams can pause when credits run low. */
export function onCreditLevel(listener: (level: CreditLevel) => void) {
  listeners.push(listener)
}

async function check() {
  const response = await fetch(`${env.coingeckoBase}/key`, {
    headers: { accept: 'application/json', [env.coingeckoHeader]: env.coingeckoKey },
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`CoinGecko /key ${response.status}`)
  const state = creditState((await response.json()) as KeyUsage)
  const before = last?.level
  last = { ...state, checkedAt: new Date().toISOString() }
  if (state.level !== before || state.level !== 'ok') {
    console.log(
      `CoinGecko credits: ${state.usedPct ?? '?'}% of the month used${state.remaining !== null ? `, ${state.remaining} left` : ''} (${state.level})`,
    )
  }
  for (const listener of listeners) listener(state.level)
}

/** Watches CoinGecko credit usage with /key every 15 min (paid plans only; the demo key has no /key). */
export function startCreditWatch() {
  if (env.coingeckoHeader !== 'x-cg-pro-api-key') return
  const run = () => void check().catch((error) => console.error('credit check failed', error))
  run()
  setInterval(run, EVERY_MS).unref()
}
