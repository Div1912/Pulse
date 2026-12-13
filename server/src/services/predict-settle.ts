import { isDue, outcomeOf, pointsFor, shouldGiveUp } from '../rules/predict'
import { pendingCalls, settleCall } from './predict-store'
import { pushTokenOf } from './alert-store'
import { closedCandle } from './predict-market'
import { sendPush } from './push'
import { findUser } from './user-store'

const TICK_MS = 15_000

async function settleDue() {
  const now = Date.now()
  for (const call of pendingCalls()) {
    if (!isDue(now, call.candleOpen, call.tf)) continue
    try {
      const candle = await closedCandle(call.pool, call.tf, call.candleOpen)
      let settled
      if (candle) {
        const outcome = outcomeOf(call.direction, candle.open, candle.close)
        settled = settleCall(
          call.id,
          outcome,
          pointsFor(outcome, findUser(call.user)?.isGenesis ?? false),
          outcome === 'void' ? 'The candle closed flat, so the call was refunded.' : null,
        )
      } else if (shouldGiveUp(now, call.candleOpen, call.tf)) {
        settled = settleCall(call.id, 'void', 0, 'Data unavailable. The call was voided.')
      }
      const to = settled ? pushTokenOf(call.user) : null
      if (settled && to) {
        const word =
          settled.outcome === 'won'
            ? `Right! +${settled.points} points`
            : settled.outcome === 'lost'
              ? 'Not this time'
              : 'Refunded'
        void sendPush({
          body: `${call.symbol} ${call.tf} min ${call.direction.toUpperCase()}`,
          data: { mint: call.mint, symbol: call.symbol },
          title: word,
          to,
        })
      }
    } catch (error) {
      console.error('settle failed', call.id, error)
    }
  }
}

let running = false

export function startPredictSettle() {
  const tick = async () => {
    if (running) return
    running = true
    try {
      await settleDue()
    } finally {
      running = false
    }
  }
  setInterval(() => void tick(), TICK_MS).unref()
}
