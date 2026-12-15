import { addAlert, pushTokenOf } from './alert-store'
import { sendPush } from './push'

export interface TxNotification {
  caption: string
  cluster?: 'mainnet' | 'devnet'
  mint: string
  screen: 'portfolio' | 'perps' | 'history' | 'predict' | 'versus'
  signature?: string | null
  symbol: string
  title: string
  wallet: string
}

/**
 * Records a confirmed transaction in the wallet's Alerts inbox and fires a Firebase push notification when the wallet
 * has a registered push token. Never throws or blocks the transaction response.
 */
export function notifyTransaction(n: TxNotification): void {
  try {
    addAlert({
      at: Date.now(),
      caption: n.caption,
      mint: n.mint,
      symbol: n.symbol,
      title: n.title,
      type: 'transaction',
      user: n.wallet,
    })
  } catch (error) {
    console.error('tx alert save failed', String(error))
  }

  const token = pushTokenOf(n.wallet)
  if (!token) return
  void sendPush({
    body: n.caption,
    channelId: 'alerts',
    data: {
      ...(n.cluster ? { cluster: n.cluster } : {}),
      mint: n.mint,
      screen: n.screen,
      symbol: n.symbol,
      ...(n.signature ? { txSig: n.signature } : {}),
      type: 'transaction',
    },
    tag: n.signature ? `tx:${n.signature}` : undefined,
    title: n.title,
    to: token,
  }).catch((error: unknown) => console.error('tx push failed', String(error)))
}
