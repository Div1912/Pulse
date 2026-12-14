/**
 * Admin tool for the pulse_markets program (devnet until audited). Reads server/.env.
 *
 *   npx tsx --env-file=.env scripts/pulse-markets.ts init <stakeMint> <treasuryTokenAccount>
 *   npx tsx --env-file=.env scripts/pulse-markets.ts manual "<question>" "<outcome A>" "<outcome B>" [...] --lock <min> --end <min>
 *   npx tsx --env-file=.env scripts/pulse-markets.ts battle "<question>" <SYM:feedHex> <SYM:feedHex> [...] --lock <min> --end <min>
 *   npx tsx --env-file=.env scripts/pulse-markets.ts target "<question>" <SYM:feedHex> <targetPrice> --lock <min> --end <min>
 *   npx tsx --env-file=.env scripts/pulse-markets.ts propose <marketId> <outcomeIndex>
 *   npx tsx --env-file=.env scripts/pulse-markets.ts decide <marketId> <outcomeIndex|void>
 *   npx tsx --env-file=.env scripts/pulse-markets.ts collect-fee <marketId>
 *   npx tsx --env-file=.env scripts/pulse-markets.ts pause | unpause
 *
 * PULSE_ADMIN_KEYPAIR: JSON byte array of the admin (and resolver) key. --lock is minutes until staking closes;
 * --end is minutes after lock until the market ends. Deadline = end + 24 h. Pyth feed ids: https://pyth.network/developers/price-feed-ids
 */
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
  type Instruction,
} from '@solana/kit'

import {
  adminDecideIx,
  createMarketIx,
  initConfigIx,
  parseDecimalPrice,
  proposeManualIx,
  setPausedIx,
} from '../src/services/pulse-markets/admin'
import { collectFeeIx, fetchConfig, pulseMarketsEnv } from '../src/services/pulse-markets/client'
import { metaHash, saveMeta, type MarketMeta } from '../src/services/pulse-markets/meta-store'
import { flushPersistence, startPersistence } from '../src/persist'

const raw = process.env.PULSE_ADMIN_KEYPAIR
if (!raw) throw new Error('Set PULSE_ADMIN_KEYPAIR in server/.env (JSON byte array).')
const signer = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(raw) as number[]))
const rpc = createSolanaRpc(pulseMarketsEnv().rpc)

async function send(ix: Instruction) {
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
  console.log('sent', getSignatureFromTransaction(tx))
}

const args = process.argv.slice(2)
const flag = (name: string, fallback: number) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? Number(args[i + 1]) : fallback
}
const positional = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
const [command, ...rest] = positional

await startPersistence()

async function create(kind: 'manual' | 'battle', question: string, items: string[]) {
  const config = await fetchConfig()
  if (!config) throw new Error('Run init first.')
  const now = Math.floor(Date.now() / 1000)
  const lockTs = now + flag('lock', 60) * 60
  const endTs = lockTs + Math.max(1, flag('end', 60)) * 60
  const outcomes = kind === 'battle' ? items.map((i) => i.split(':')[0] as string) : items
  const feeds = kind === 'battle' ? items.map((i) => i.split(':')[1] ?? '') : []
  const meta: MarketMeta = { outcomes, question, ...(kind === 'battle' ? { symbols: outcomes } : {}) }
  await send(
    await createMarketIx(signer.address, address(config.stakeMint), config.nextMarketId, {
      endTs,
      feeds,
      kind,
      lockTs,
      metaHash: metaHash(meta),
      outcomes: outcomes.length,
      resolveDeadline: endTs + 24 * 3600,
      startTs: lockTs,
      targetExpo: 0,
      targetPrice: 0n,
    }),
  )
  saveMeta(config.nextMarketId, meta)
  console.log(`market ${config.nextMarketId} created`)
}

switch (command) {
  case 'init': {
    const [mint, treasury] = rest
    if (!mint || !treasury) throw new Error('init <stakeMint> <treasuryTokenAccount>')
    await send(
      await initConfigIx(signer.address, address(mint), {
        disputeSecs: 2 * 3600,
        feeBps: 200,
        maxConfBps: 100,
        maxStake: 1_000_000_000n,
        maxStalenessSecs: 30,
        minStake: 1_000_000n,
        resolver: signer.address,
        treasury: address(treasury),
      }),
    )
    break
  }
  case 'manual':
  case 'battle': {
    const [question, ...items] = rest
    if (!question || items.length < 2) throw new Error(`${command} "<question>" <at least two outcomes>`)
    await create(command, question, items)
    break
  }
  case 'target': {
    const [question, symFeed, targetRaw] = rest
    if (!question || !symFeed || !targetRaw) throw new Error('target "<question>" <SYM:feedHex> <targetPrice>')
    const config = await fetchConfig()
    if (!config) throw new Error('Run init first.')
    const [symbol, feed] = symFeed.split(':')
    if (!symbol || !feed) throw new Error('Pass <SYM:feedHex>, e.g. SOL:ef0d8b...')
    const { expo, price } = parseDecimalPrice(targetRaw)
    const now = Math.floor(Date.now() / 1000)
    const lockTs = now + flag('lock', 60) * 60
    const endTs = lockTs + Math.max(1, flag('end', 60)) * 60
    const meta: MarketMeta = { outcomes: ['Yes', 'No'], question, symbols: [symbol] }
    await send(
      await createMarketIx(signer.address, address(config.stakeMint), config.nextMarketId, {
        endTs,
        feeds: [feed],
        kind: 'target',
        lockTs,
        metaHash: metaHash(meta),
        outcomes: 2,
        resolveDeadline: endTs + 24 * 3600,
        startTs: lockTs,
        targetExpo: expo,
        targetPrice: price,
      }),
    )
    saveMeta(config.nextMarketId, meta)
    console.log(`target market ${config.nextMarketId} created`)
    break
  }
  case 'propose': {
    const [id, outcome] = rest
    await send(await proposeManualIx(signer.address, BigInt(id ?? ''), Number(outcome)))
    break
  }
  case 'decide': {
    const [id, choice] = rest
    if (!id || !choice) throw new Error('decide <marketId> <outcomeIndex|void>')
    const outcome = choice.toLowerCase() === 'void' ? null : Number(choice)
    await send(await adminDecideIx(signer.address, BigInt(id), outcome))
    break
  }
  case 'collect-fee': {
    const [id] = rest
    if (!id) throw new Error('collect-fee <marketId>')
    const config = await fetchConfig()
    if (!config) throw new Error('Run init first.')
    await send(await collectFeeIx(BigInt(id), address(config.stakeMint), address(config.treasury)))
    break
  }
  case 'pause':
  case 'unpause':
    await send(await setPausedIx(signer.address, command === 'pause'))
    break
  default:
    console.log('Commands: init, manual, battle, target, propose, decide, collect-fee, pause, unpause')
}
await flushPersistence()
