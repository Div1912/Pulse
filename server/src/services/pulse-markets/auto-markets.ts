import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from '@solana/kit'

import { perpMarkets } from '../phoenix'
import { createMarketIx, type MarketInput } from './admin'
import { fetchConfig, fetchMarkets, isPulseMarketsConfigured, pulseMarketsEnv } from './client'
import { metaHash, metaOf, saveMeta, type MarketMeta } from './meta-store'

/** Verified Pyth Hermes crypto price feed IDs (identical on Devnet & Mainnet). */
export const PYTH_FEEDS = {
  BONK: '0x72b021217ca3fe68922a19aaf990109cb9d84e9ad004b4d2025ad6f529314419',
  BTC: '0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43',
  ETH: '0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace',
  JUP: '0x0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996',
  SOL: '0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
  SUI: '0x23d7315113f5b1d3ba7a83604c44b94d79f4fd69af77f804fc7f920a6dc65744',
  WIF: '0x4ca4beeca86f0d164160323817a4e42b10010a724c2217c6ee41b54cd4cc61fc',
} as const

/** Rounds a live USD price cleanly to a human-readable target ~0.5% above current mark. */
export function niceTargetPrice(livePrice: number): { label: string; targetPrice: bigint; targetExpo: number } {
  const bumped = livePrice * 1.005
  if (bumped >= 1000) {
    const rounded = Math.ceil(bumped / 100) * 100
    return { label: `$${rounded.toLocaleString('en-US')}`, targetExpo: 0, targetPrice: BigInt(rounded) }
  }
  if (bumped >= 10) {
    const rounded = Math.ceil(bumped * 2) / 2
    return { label: `$${rounded.toFixed(2)}`, targetExpo: -2, targetPrice: BigInt(Math.round(rounded * 100)) }
  }
  const rounded = Math.ceil(bumped * 100) / 100
  return { label: `$${rounded.toFixed(2)}`, targetExpo: -2, targetPrice: BigInt(Math.round(rounded * 100)) }
}

interface MarketBlueprint {
  key: string
  meta: MarketMeta
  input: (nowSec: number) => Omit<MarketInput, 'metaHash'>
}

function blueprints(solPrice: number, btcPrice: number): MarketBlueprint[] {
  const solTgt = niceTargetPrice(solPrice)
  const btcTgt = niceTargetPrice(btcPrice)
  const HOUR = 3600
  return [
    {
      input: (now) => ({
        endTs: now + 3 * HOUR,
        feeds: [PYTH_FEEDS.SOL, PYTH_FEEDS.ETH, PYTH_FEEDS.BTC],
        kind: 'battle',
        lockTs: now + HOUR,
        outcomes: 3,
        resolveDeadline: now + 9 * HOUR,
        startTs: now + HOUR,
        targetExpo: 0,
        targetPrice: 0n,
      }),
      key: 'battle:SOL-ETH-BTC',
      meta: {
        outcomes: ['SOL wins', 'ETH wins', 'BTC wins'],
        question: '2-Hour Major Battle: SOL vs ETH vs BTC — top gainer?',
        symbols: ['SOL', 'ETH', 'BTC'],
      },
    },
    {
      input: (now) => ({
        endTs: now + 3 * HOUR,
        feeds: [PYTH_FEEDS.BONK, PYTH_FEEDS.WIF],
        kind: 'battle',
        lockTs: now + HOUR,
        outcomes: 2,
        resolveDeadline: now + 9 * HOUR,
        startTs: now + HOUR,
        targetExpo: 0,
        targetPrice: 0n,
      }),
      key: 'battle:BONK-WIF',
      meta: {
        outcomes: ['BONK wins', 'WIF wins'],
        question: '2-Hour Meme Battle: BONK vs WIF — who pumps harder?',
        symbols: ['BONK', 'WIF'],
      },
    },
    {
      input: (now) => ({
        endTs: now + 3 * HOUR,
        feeds: [PYTH_FEEDS.JUP, PYTH_FEEDS.SUI],
        kind: 'battle',
        lockTs: now + HOUR,
        outcomes: 2,
        resolveDeadline: now + 9 * HOUR,
        startTs: now + HOUR,
        targetExpo: 0,
        targetPrice: 0n,
      }),
      key: 'battle:JUP-SUI',
      meta: {
        outcomes: ['JUP wins', 'SUI wins'],
        question: '2-Hour Ecosystem Battle: JUP vs SUI — who outperforms?',
        symbols: ['JUP', 'SUI'],
      },
    },
    {
      input: (now) => ({
        endTs: now + 2 * HOUR,
        feeds: [PYTH_FEEDS.SOL],
        kind: 'target',
        lockTs: now + HOUR,
        outcomes: 2,
        resolveDeadline: now + 8 * HOUR,
        startTs: now + HOUR,
        targetExpo: solTgt.targetExpo,
        targetPrice: solTgt.targetPrice,
      }),
      key: 'target:SOL',
      meta: {
        outcomes: ['Yes', 'No'],
        question: `Will SOL trade above ${solTgt.label} in 2 hours?`,
        symbols: ['SOL'],
      },
    },
    {
      input: (now) => ({
        endTs: now + 2 * HOUR,
        feeds: [PYTH_FEEDS.BTC],
        kind: 'target',
        lockTs: now + HOUR,
        outcomes: 2,
        resolveDeadline: now + 8 * HOUR,
        startTs: now + HOUR,
        targetExpo: btcTgt.targetExpo,
        targetPrice: btcTgt.targetPrice,
      }),
      key: 'target:BTC',
      meta: {
        outcomes: ['Yes', 'No'],
        question: `Will BTC trade above ${btcTgt.label} in 2 hours?`,
        symbols: ['BTC'],
      },
    },
  ]
}

const TARGET_OPEN_MARKETS = 4
let seeding = false

/**
 * Keeps Devnet Pulse Exclusive populated with live, Pyth-auto-settled crypto battles and price targets sized from
 * current CoinGecko/Phoenix prices. Never creates duplicates of already-open market types.
 */
export async function ensureLivePulseMarkets(): Promise<number> {
  if (seeding || !isPulseMarketsConfigured()) return 0
  const envCfg = pulseMarketsEnv()
  if (envCfg.cluster !== 'devnet') return 0
  const rawAdmin = process.env.PULSE_ADMIN_KEYPAIR
  if (!rawAdmin) return 0

  seeding = true
  let created = 0
  try {
    const config = await fetchConfig()
    if (!config || config.paused) return 0
    const nowSec = Math.floor(Date.now() / 1000)
    const existing = await fetchMarkets()
    const openVerified = existing.filter((m) => {
      if (m.status !== 'open' || nowSec >= m.lockTs) return false
      const meta = metaOf(m.id)
      return meta !== null && Buffer.from(metaHash(meta)).equals(Buffer.from(m.metaHash))
    })
    if (openVerified.length >= TARGET_OPEN_MARKETS) return 0

    const openQuestions = new Set(openVerified.map((m) => metaOf(m.id)?.symbols?.join('-') ?? ''))
    const live = await perpMarkets().catch(() => [])
    const solPrice = live.find((m) => m.symbol === 'SOL')?.markPrice ?? 55
    const btcPrice = live.find((m) => m.symbol === 'BTC')?.markPrice ?? 44_000

    const admin = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(rawAdmin) as number[]))
    const rpc = createSolanaRpc(envCfg.rpc)
    let nextId = config.nextMarketId

    for (const bp of blueprints(solPrice, btcPrice)) {
      if (openVerified.length + created >= TARGET_OPEN_MARKETS) break
      const symKey = (bp.meta.symbols ?? []).join('-')
      if (openQuestions.has(symKey)) continue

      const hash = metaHash(bp.meta)
      const ix = await createMarketIx(admin.address, address(config.stakeMint), nextId, {
        ...bp.input(nowSec),
        metaHash: hash,
      })
      const { value: latest } = await rpc.getLatestBlockhash().send()
      const signed = await signTransactionMessageWithSigners(
        pipe(
          createTransactionMessage({ version: 0 }),
          (m) => setTransactionMessageFeePayerSigner(admin, m),
          (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
          (m) => appendTransactionMessageInstructions([ix], m),
        ),
      )
      const sig = getSignatureFromTransaction(signed)
      await rpc
        .sendTransaction(getBase64EncodedWireTransaction(signed) as never, {
          encoding: 'base64',
          preflightCommitment: 'confirmed',
        })
        .send()
      // Confirm sequentially so config.nextMarketId increments cleanly before the next market.
      for (let i = 0; i < 14; i++) {
        const st = await rpc
          .getSignatureStatuses([sig])
          .send()
          .catch(() => null)
        const s = st?.value[0]
        if (s?.confirmationStatus === 'confirmed' || s?.confirmationStatus === 'finalized') break
        await new Promise((r) => setTimeout(r, 700))
      }
      saveMeta(nextId, bp.meta)
      openQuestions.add(symKey)
      nextId += 1n
      created += 1
      console.log(`pulse auto-market: created #${nextId - 1n} "${bp.meta.question}" (${sig})`)
    }
    return created
  } catch (error) {
    console.error('pulse auto-market:', error instanceof Error ? error.message : error)
    return created
  } finally {
    seeding = false
  }
}
