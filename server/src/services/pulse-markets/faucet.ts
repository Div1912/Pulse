import {
  AccountRole,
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
  type Address,
  type Instruction,
} from '@solana/kit'

import type { PulseBalanceResponse, PulseFaucetResponse } from '../../api-types'
import {
  associatedTokenAddress,
  fetchConfig,
  mintDecimals,
  pulseMarketsEnv,
  PulseMarketsError,
  TOKEN_PROGRAM,
} from './client'

const SYSTEM_PROGRAM = address('11111111111111111111111111111111')
const ATA_PROGRAM = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')

const FAUCET_USD = 100
const FAUCET_SOL_LAMPORTS = 50_000_000n // 0.05 Devnet SOL for gas
const MIN_DEVNET_SOL_LAMPORTS = 30_000_000n // Top up if below 0.03 Devnet SOL
const MAX_BALANCE_USD = 500
const COOLDOWN_MS = 5 * 60_000

const lastClaimByWallet = new Map<string, number>()

export function systemTransferIx(from: Address, to: Address, lamports: bigint): Instruction {
  const data = new Uint8Array(12)
  const view = new DataView(data.buffer)
  view.setUint32(0, 2, true) // SystemInstruction::Transfer
  view.setBigUint64(4, lamports, true)
  return {
    accounts: [
      { address: from, role: AccountRole.WRITABLE_SIGNER },
      { address: to, role: AccountRole.WRITABLE },
    ],
    data,
    programAddress: SYSTEM_PROGRAM,
  }
}

export function createAtaIdempotentIx(payer: Address, ata: Address, owner: Address, mint: Address): Instruction {
  return {
    accounts: [
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: ata, role: AccountRole.WRITABLE },
      { address: owner, role: AccountRole.READONLY },
      { address: mint, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
      { address: TOKEN_PROGRAM, role: AccountRole.READONLY },
    ],
    data: new Uint8Array([1]), // CreateIdempotent
    programAddress: ATA_PROGRAM,
  }
}

export function mintToIx(mint: Address, destAta: Address, authority: Address, amount: bigint): Instruction {
  const data = new Uint8Array(9)
  data[0] = 7 // TokenInstruction::MintTo
  new DataView(data.buffer).setBigUint64(1, amount, true)
  return {
    accounts: [
      { address: mint, role: AccountRole.WRITABLE },
      { address: destAta, role: AccountRole.WRITABLE },
      { address: authority, role: AccountRole.READONLY_SIGNER },
    ],
    data,
    programAddress: TOKEN_PROGRAM,
  }
}

export function isFaucetEnabled(): boolean {
  return pulseMarketsEnv().cluster === 'devnet' && Boolean(process.env.PULSE_ADMIN_KEYPAIR)
}

export function faucetCooldownSec(wallet: string, nowMs = Date.now()): number {
  const last = lastClaimByWallet.get(wallet)
  if (!last) return 0
  const rem = Math.ceil((last + COOLDOWN_MS - nowMs) / 1000)
  return rem > 0 ? rem : 0
}

export async function devnetBalance(wallet: string): Promise<PulseBalanceResponse> {
  const envCfg = pulseMarketsEnv()
  const config = await fetchConfig()
  if (!config) throw new PulseMarketsError(503, 'not_deployed', 'Pulse Exclusive markets are not live yet.')
  const decimals = await mintDecimals(address(config.stakeMint))
  const rpc = createSolanaRpc(envCfg.rpc)
  const owner = address(wallet)
  const ata = await associatedTokenAddress(owner, address(config.stakeMint))
  const [solRes, ataRes] = await Promise.all([
    rpc.getBalance(owner).send(),
    rpc
      .getTokenAccountBalance(ata)
      .send()
      .catch(() => null),
  ])
  const rawToken = BigInt(ataRes?.value.amount ?? '0')
  return {
    cluster: envCfg.cluster,
    cooldownSec: faucetCooldownSec(wallet),
    devnetSol: Number(solRes.value) / 1e9,
    faucetAvailable: isFaucetEnabled(),
    maxStakeUsd: Number(config.maxStake) / 10 ** decimals,
    minStakeUsd: Number(config.minStake) / 10 ** decimals,
    testUsdc: Number(rawToken) / 10 ** decimals,
  }
}

/**
 * Devnet-only 1-tap faucet: mints $100 Test USDC (and tops up 0.05 Devnet SOL for gas if low) straight to the
 * user's same Pulse wallet address so they never have to switch networks or hunt for Devnet faucets.
 */
export async function claimDevnetFaucet(wallet: string): Promise<PulseFaucetResponse> {
  const envCfg = pulseMarketsEnv()
  if (envCfg.cluster !== 'devnet') {
    throw new PulseMarketsError(400, 'mainnet_no_faucet', 'The test faucet is only available on Devnet.')
  }
  const rawKey = process.env.PULSE_ADMIN_KEYPAIR
  if (!rawKey) {
    throw new PulseMarketsError(503, 'faucet_off', 'The Devnet test faucet is not configured on this server.')
  }
  const wait = faucetCooldownSec(wallet)
  if (wait > 0) {
    throw new PulseMarketsError(429, 'faucet_cooldown', `Please wait ${wait}s before claiming more Test USDC.`)
  }

  const config = await fetchConfig()
  if (!config) throw new PulseMarketsError(503, 'not_deployed', 'Pulse Exclusive markets are not live yet.')
  const decimals = await mintDecimals(address(config.stakeMint))
  const rpc = createSolanaRpc(envCfg.rpc)
  const owner = address(wallet)
  const mint = address(config.stakeMint)
  const ata = await associatedTokenAddress(owner, mint)

  const [solRes, ataRes] = await Promise.all([
    rpc.getBalance(owner).send(),
    rpc
      .getTokenAccountBalance(ata)
      .send()
      .catch(() => null),
  ])
  const currentUsd = Number(BigInt(ataRes?.value.amount ?? '0')) / 10 ** decimals
  if (currentUsd >= MAX_BALANCE_USD) {
    throw new PulseMarketsError(
      409,
      'already_funded',
      `You already have $${currentUsd.toFixed(0)} Test USDC. Stake some before claiming more!`,
    )
  }

  const admin = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(rawKey) as number[]))
  const needsSol = solRes.value < MIN_DEVNET_SOL_LAMPORTS
  const mintAmount = BigInt(FAUCET_USD) * BigInt(10 ** decimals)

  const ixs: Instruction[] = []
  if (needsSol) ixs.push(systemTransferIx(admin.address, owner, FAUCET_SOL_LAMPORTS))
  ixs.push(createAtaIdempotentIx(admin.address, ata, owner, mint))
  ixs.push(mintToIx(mint, ata, admin.address, mintAmount))

  const { value: latest } = await rpc.getLatestBlockhash().send()
  const signed = await signTransactionMessageWithSigners(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(admin, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
      (m) => appendTransactionMessageInstructions(ixs, m),
    ),
  )
  const signature = getSignatureFromTransaction(signed)
  await rpc
    .sendTransaction(getBase64EncodedWireTransaction(signed) as never, {
      encoding: 'base64',
      preflightCommitment: 'confirmed',
    })
    .send()

  // Wait briefly for confirmation so the immediate balance readout reflects the new funds.
  for (let i = 0; i < 12; i++) {
    const st = await rpc
      .getSignatureStatuses([signature])
      .send()
      .catch(() => null)
    const s = st?.value[0]
    if (s?.confirmationStatus === 'confirmed' || s?.confirmationStatus === 'finalized') break
    await new Promise((r) => setTimeout(r, 700))
  }

  lastClaimByWallet.set(wallet, Date.now())
  const updated = await devnetBalance(wallet)
  return {
    devnetSol: updated.devnetSol,
    explorerUrl: `https://solscan.io/tx/${signature}?cluster=devnet`,
    mintedUsd: FAUCET_USD,
    signature,
    solSent: needsSol ? Number(FAUCET_SOL_LAMPORTS) / 1e9 : 0,
    testUsdc: updated.testUsdc,
  }
}
