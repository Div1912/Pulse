import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createSolanaRpc,
  createTransactionMessage,
  getAddressEncoder,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getProgramDerivedAddress,
  getTransactionDecoder,
  getCompiledTransactionMessageDecoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from '@solana/kit'

import {
  decodeConfig,
  decodeMarket,
  decodePosition,
  ACCOUNT,
  IX,
  POSITION_OWNER_OFFSET,
  type ConfigAccount,
  type MarketAccount,
  type PositionAccount,
} from './layout'

/** Layer 2 runs on its own cluster (devnet until audited), apart from the mainnet RPC the rest of Pulse uses. */
export const pulseMarketsEnv = () => ({
  cluster: process.env.PULSE_MARKETS_CLUSTER === 'mainnet' ? ('mainnet' as const) : ('devnet' as const),
  programId: process.env.PULSE_MARKETS_PROGRAM_ID ?? null,
  rpc: process.env.PULSE_MARKETS_RPC ?? 'https://api.devnet.solana.com',
})

export const isPulseMarketsConfigured = () => pulseMarketsEnv().programId !== null

export class PulseMarketsError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

function program(): Address {
  const id = pulseMarketsEnv().programId
  if (!id) throw new PulseMarketsError(503, 'not_deployed', 'Pulse Exclusive markets are not live yet.')
  return address(id)
}

let rpcCache: { rpc: ReturnType<typeof createSolanaRpc>; url: string } | null = null
const rpc = () => {
  const url = pulseMarketsEnv().rpc
  if (rpcCache?.url !== url) rpcCache = { rpc: createSolanaRpc(url), url }
  return rpcCache.rpc
}

export const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const ATA_PROGRAM = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
const SYSTEM_PROGRAM = address('11111111111111111111111111111111')
const enc = getAddressEncoder()
const text = (s: string) => new TextEncoder().encode(s)
const u64le = (n: bigint) => {
  const b = new Uint8Array(8)
  new DataView(b.buffer).setBigUint64(0, n, true)
  return b
}

const pda = async (seeds: Uint8Array[]) => (await getProgramDerivedAddress({ programAddress: program(), seeds }))[0]

export const configPda = () => pda([text('config')])
export const marketPda = (id: bigint) => pda([text('market'), u64le(id)])
export const vaultPda = async (market: Address) => pda([text('vault'), new Uint8Array(enc.encode(market))])
export const positionPda = async (market: Address, owner: Address, outcome: number) =>
  pda([
    text('position'),
    new Uint8Array(enc.encode(market)),
    new Uint8Array(enc.encode(owner)),
    new Uint8Array([outcome]),
  ])

export async function associatedTokenAddress(owner: Address, mint: Address) {
  const [ata] = await getProgramDerivedAddress({
    programAddress: ATA_PROGRAM,
    seeds: [enc.encode(owner), enc.encode(TOKEN_PROGRAM), enc.encode(mint)],
  })
  return ata
}

const b64 = getBase64Encoder()

async function accountBytes(key: Address): Promise<Uint8Array | null> {
  const { value } = await rpc().getAccountInfo(key, { encoding: 'base64' }).send()
  if (!value) return null
  return new Uint8Array(b64.encode(value.data[0]))
}

async function programAccounts(disc: readonly number[], extra?: { bytes: string; offset: number }) {
  const filters = [
    { memcmp: { bytes: getBase58Decoder().decode(new Uint8Array(disc)), encoding: 'base58', offset: 0n } },
    ...(extra ? [{ memcmp: { bytes: extra.bytes, encoding: 'base58', offset: BigInt(extra.offset) } }] : []),
  ] as const
  const list = await rpc()
    .getProgramAccounts(program(), { encoding: 'base64', filters: filters as never })
    .send()
  return (list as unknown as { account: { data: [string, string] }; pubkey: string }[]).map((a) => ({
    bytes: new Uint8Array(b64.encode(a.account.data[0])),
    pubkey: a.pubkey,
  }))
}

export async function fetchConfig(): Promise<ConfigAccount | null> {
  const bytes = await accountBytes(await configPda())
  return bytes ? decodeConfig(bytes) : null
}

export async function fetchMarkets(): Promise<(MarketAccount & { address: string })[]> {
  const list = await programAccounts(ACCOUNT.Market)
  return list.flatMap((a) => {
    const m = decodeMarket(a.bytes)
    return m ? [{ ...m, address: a.pubkey }] : []
  })
}

export async function fetchPositions(owner: string): Promise<(PositionAccount & { address: string })[]> {
  const list = await programAccounts(ACCOUNT.Position, { bytes: owner, offset: POSITION_OWNER_OFFSET })
  return list.flatMap((a) => {
    const p = decodePosition(a.bytes)
    return p ? [{ ...p, address: a.pubkey }] : []
  })
}

/** All user positions in one market (market pubkey sits right after the 8-byte Anchor discriminator). */
export async function fetchMarketPositions(marketAddress: string): Promise<(PositionAccount & { address: string })[]> {
  const list = await programAccounts(ACCOUNT.Position, { bytes: marketAddress, offset: 8 })
  return list.flatMap((a) => {
    const p = decodePosition(a.bytes)
    return p ? [{ ...p, address: a.pubkey }] : []
  })
}

const meta = (pubkey: Address, role: AccountRole) => ({ address: pubkey, role })

export async function placeStakeIx(input: {
  amount: bigint
  marketId: bigint
  mint: Address
  outcome: number
  user: Address
}): Promise<Instruction> {
  const market = await marketPda(input.marketId)
  const data = new Uint8Array(8 + 1 + 8)
  data.set(IX.placeStake, 0)
  data[8] = input.outcome
  data.set(u64le(input.amount), 9)
  return {
    accounts: [
      meta(input.user, AccountRole.WRITABLE_SIGNER),
      meta(await configPda(), AccountRole.READONLY),
      meta(market, AccountRole.WRITABLE),
      meta(await positionPda(market, input.user, input.outcome), AccountRole.WRITABLE),
      meta(await vaultPda(market), AccountRole.WRITABLE),
      meta(await associatedTokenAddress(input.user, input.mint), AccountRole.WRITABLE),
      meta(input.mint, AccountRole.READONLY),
      meta(TOKEN_PROGRAM, AccountRole.READONLY),
      meta(SYSTEM_PROGRAM, AccountRole.READONLY),
    ],
    data,
    programAddress: program(),
  }
}

/** Claim (winner) or refund (voided market) for one position. */
export async function settleIx(input: {
  kind: 'claim' | 'refund'
  marketId: bigint
  mint: Address
  outcome: number
  user: Address
}): Promise<Instruction> {
  const market = await marketPda(input.marketId)
  return {
    accounts: [
      meta(input.user, AccountRole.READONLY_SIGNER),
      meta(await configPda(), AccountRole.READONLY),
      meta(market, AccountRole.READONLY),
      meta(await positionPda(market, input.user, input.outcome), AccountRole.WRITABLE),
      meta(await vaultPda(market), AccountRole.WRITABLE),
      meta(await associatedTokenAddress(input.user, input.mint), AccountRole.WRITABLE),
      meta(input.mint, AccountRole.READONLY),
      meta(TOKEN_PROGRAM, AccountRole.READONLY),
    ],
    data: new Uint8Array(input.kind === 'claim' ? IX.claim : IX.refund),
    programAddress: program(),
  }
}

/** Permissionless steps that need no oracle: finalise an undisputed manual result, void a market past its deadline. */
export async function crankIx(kind: 'finalize' | 'void', marketId: bigint): Promise<Instruction> {
  return {
    accounts: [meta(await configPda(), AccountRole.READONLY), meta(await marketPda(marketId), AccountRole.WRITABLE)],
    data: new Uint8Array(kind === 'finalize' ? IX.finalizeManual : IX.voidExpired),
    programAddress: program(),
  }
}

/** Permissionless Pyth oracle steps: snapshot battle start prices or resolve a battle / price target. */
export async function oracleCrankIx(
  kind: 'snapshot' | 'resolve',
  marketId: bigint,
  priceAccounts: Address[],
): Promise<Instruction> {
  return {
    accounts: [
      meta(await configPda(), AccountRole.READONLY),
      meta(await marketPda(marketId), AccountRole.WRITABLE),
      ...priceAccounts.map((a) => meta(a, AccountRole.READONLY)),
    ],
    data: new Uint8Array(kind === 'snapshot' ? IX.snapshotStart : IX.resolveOracle),
    programAddress: program(),
  }
}

/** Permissionless sweep of the resolved market's fee from its vault into the config treasury. */
export async function collectFeeIx(marketId: bigint, mint: Address, treasury: Address): Promise<Instruction> {
  const market = await marketPda(marketId)
  return {
    accounts: [
      meta(await configPda(), AccountRole.READONLY),
      meta(market, AccountRole.WRITABLE),
      meta(await vaultPda(market), AccountRole.WRITABLE),
      meta(treasury, AccountRole.WRITABLE),
      meta(mint, AccountRole.READONLY),
      meta(TOKEN_PROGRAM, AccountRole.READONLY),
    ],
    data: new Uint8Array(IX.collectFee),
    programAddress: program(),
  }
}

/** Unsigned transaction, fee paid by `feePayer`, as base64 for the phone to sign. */
export async function unsignedTransaction(feePayer: Address, instructions: Instruction[]) {
  const { value: latest } = await rpc().getLatestBlockhash().send()
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  )
  return getBase64EncodedWireTransaction(compileTransaction(message))
}

/**
 * Sends a transaction the phone signed. Only relays transactions that call this program and are paid by the
 * signed-in wallet, so the server is not an open relay.
 */
export async function sendSigned(base64: string, wallet: string): Promise<string> {
  const tx = getTransactionDecoder().decode(b64.encode(base64))
  const message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
  const keys = message.staticAccounts as string[]
  if (keys[0] !== wallet || !keys.includes(program())) {
    throw new PulseMarketsError(400, 'bad_transaction', 'That transaction is not a Pulse market transaction.')
  }
  return rpc()
    .sendTransaction(base64 as never, { encoding: 'base64', preflightCommitment: 'confirmed' })
    .send()
}

const decimalsCache = new Map<string, number>()
/** Decimals of the stake mint (byte 44 of an SPL mint account). */
export async function mintDecimals(mint: Address): Promise<number> {
  const hit = decimalsCache.get(mint)
  if (hit !== undefined) return hit
  const bytes = await accountBytes(mint)
  if (!bytes || bytes.length < 45) throw new PulseMarketsError(502, 'no_mint', 'The stake token was not found.')
  const decimals = bytes[44] as number
  decimalsCache.set(mint, decimals)
  return decimals
}
