import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Instruction,
} from '@solana/kit'

import { crankPlan } from '../../rules/pulse-markets'
import { notifyTransaction } from '../tx-notify'
import { ensureLivePulseMarkets } from './auto-markets'
import {
  collectFeeIx,
  crankIx,
  fetchConfig,
  fetchMarketPositions,
  fetchMarkets,
  isPulseMarketsConfigured,
  mintDecimals,
  pulseMarketsEnv,
} from './client'
import { metaOf } from './meta-store'
import { executePythCrank } from './pyth'

/**
 * Background job:
 * - posts Pyth prices to snapshot price battles at start_ts and resolve battles / price targets at end_ts,
 * - finalises undisputed manual results and voids markets past their deadline,
 * - sweeps resolved markets' protocol fees into the treasury.
 *
 * Runs only when PULSE_CRANK_KEYPAIR (a JSON byte array of a small fee-payer key) is set. That key pays
 * transaction fees only; it never holds or moves user funds.
 */
export function startPulseCrank(intervalMs = 60_000) {
  const raw = process.env.PULSE_CRANK_KEYPAIR
  if (!raw || !isPulseMarketsConfigured()) return null
  const secret = new Uint8Array(JSON.parse(raw) as number[])
  const rpcUrl = pulseMarketsEnv().rpc
  const rpc = createSolanaRpc(rpcUrl)
  let running = false
  let lastSeedAt = 0

  const sendSimple = async (signer: Awaited<ReturnType<typeof createKeyPairSignerFromBytes>>, ix: Instruction) => {
    const { value: latest } = await rpc.getLatestBlockhash().send()
    const tx = await signTransactionMessageWithSigners(
      pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayerSigner(signer, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
        (m) => appendTransactionMessageInstructions([ix], m),
      ),
    )
    await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: 'base64' }).send()
  }

  const tick = async () => {
    if (running) return
    running = true
    try {
      if (Date.now() - lastSeedAt >= 5 * 60_000) {
        lastSeedAt = Date.now()
        await ensureLivePulseMarkets()
      }
      const [signer, config, markets] = await Promise.all([
        createKeyPairSignerFromBytes(secret),
        fetchConfig(),
        fetchMarkets(),
      ])
      if (!config) return
      for (const step of crankPlan(markets, Math.floor(Date.now() / 1000))) {
        try {
          if (step.step === 'snapshot' || step.step === 'resolve') {
            await executePythCrank({
              at: step.at,
              feeds: step.feeds,
              marketId: step.id,
              maxConfBps: config.maxConfBps,
              maxStalenessSecs: config.maxStalenessSecs,
              rpcUrl,
              secret,
              step: step.step,
            })
          } else if (step.step === 'collectFee') {
            await sendSimple(signer, await collectFeeIx(step.id, address(config.stakeMint), address(config.treasury)))
          } else {
            await sendSimple(signer, await crankIx(step.step, step.id))
          }
          console.log(`pulse crank: ${step.step} market ${step.id}`)
          if (step.step === 'resolve' || step.step === 'finalize' || step.step === 'void') {
            void notifyMarketSettled(step.id, config.stakeMint).catch((e) =>
              console.error('pulse settle notify failed', e instanceof Error ? e.message : e),
            )
          }
        } catch (error) {
          console.error(`pulse crank ${step.step} market ${step.id}`, error instanceof Error ? error.message : error)
        }
      }
    } catch (error) {
      console.error('pulse crank', error)
    } finally {
      running = false
    }
  }
  const timer = setInterval(() => void tick(), intervalMs)
  void tick()
  return timer
}

/** Pushes an on-chain settlement / win / refund alert to every wallet holding a position in the settled market. */
async function notifyMarketSettled(marketId: bigint, stakeMint: string) {
  const [markets, decimals] = await Promise.all([fetchMarkets(), mintDecimals(address(stakeMint))])
  const market = markets.find((m) => m.id === marketId)
  if (!market || (market.status !== 'resolved' && market.status !== 'voided')) return
  const positions = await fetchMarketPositions(market.address)
  if (positions.length === 0) return

  const meta = metaOf(marketId)
  const question = meta?.question ?? `Market #${marketId.toString()}`
  const winnerLabel = meta?.outcomes[market.winner] ?? `Outcome ${market.winner + 1}`
  const cluster = pulseMarketsEnv().cluster

  for (const pos of positions) {
    if (pos.settled) continue
    const stakeUsd = Number(pos.amount) / 10 ** decimals
    const pickLabel = meta?.outcomes[pos.outcome] ?? `Outcome ${pos.outcome + 1}`
    if (market.status === 'voided') {
      notifyTransaction({
        caption: `"${question}" was refunded. Tap to claim your $${stakeUsd.toFixed(2)} stake back into your wallet.`,
        cluster,
        mint: 'PREDICT',
        screen: 'predict',
        symbol: 'USDC',
        title: `Market refunded ($${stakeUsd.toFixed(2)} ready)`,
        wallet: pos.owner,
      })
    } else if (pos.outcome === market.winner) {
      notifyTransaction({
        caption: `Your "${pickLabel}" pick won on "${question}". Tap to claim your payout directly to your wallet.`,
        cluster,
        mint: 'PREDICT',
        screen: 'predict',
        symbol: 'USDC',
        title: `You won! ${pickLabel} took it`,
        wallet: pos.owner,
      })
    } else {
      notifyTransaction({
        caption: `"${question}" has settled with ${winnerLabel} winning. Open Pulse Predict to view the final pool.`,
        cluster,
        mint: 'PREDICT',
        screen: 'predict',
        symbol: 'USDC',
        title: `Market settled: ${winnerLabel} won`,
        wallet: pos.owner,
      })
    }
  }
}
