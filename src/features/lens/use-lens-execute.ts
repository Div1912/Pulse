import { useStore } from '@nanostores/react'
import { useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { recordLensJournal } from '@/features/lens/data-access/lens-api'
import type { PerpReceiptState } from '@/features/lens/ui/lens-perp-receipt-modal'
import { $perpMode } from '@/features/perps/perp-mode-store'
import { buildOpen, submitPerp } from '@/features/perps/perps-api'
import { signOrderTransaction } from '@/features/swap/util/sign-order'
import { isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import type { LensEvaluateResponse, PerpOpenQuote } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'

export function useLensExecute() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const session = useStore($session)
  const perpMode = useStore($perpMode)
  const { signTransactions } = useMobileWallet()

  const [busyLabel, setBusyLabel] = useState<'market' | 'limit' | null>(null)
  const [receipt, setReceipt] = useState<PerpReceiptState | null>(null)
  const [pendingEval, setPendingEval] = useState<{ ev: LensEvaluateResponse; isLimit: boolean } | null>(null)

  const signedIn = session !== null && !session.user.local && isBackendConfigured

  function openSpotReview(ev: LensEvaluateResponse) {
    if (!ev.asset.mint || !ev.marketSizing.notionalUsd) return
    const amountUsd = Math.max(1, Math.round(ev.marketSizing.notionalUsd * 100) / 100)
    const exactTp = ev.math.activeTarget && ev.math.activeTarget > 0 ? ev.math.activeTarget : undefined
    const exactSl = ev.draft.stopLoss && ev.draft.stopLoss > 0 ? ev.draft.stopLoss : undefined
    const noExits = !exactTp && !exactSl

    const proceed = async () => {
      let journalId: string | undefined
      if (signedIn && session) {
        try {
          const saved = await recordLensJournal(session.token, {
            decision: 'prepared',
            draft: ev.draft,
            mode: perpMode,
            openPractice: false,
            riskBudgetUsd: ev.marketSizing.effectiveRiskUsd,
            venue: 'spot',
          })
          journalId = saved.entry.id
          void queryClient.invalidateQueries({ queryKey: ['lens-journal'] })
        } catch {
          // Proceed to review even if journal preparation failed.
        }
      }
      router.push(
        ROUTES.review(ev.asset.mint!, ev.asset.symbol, amountUsd, {
          ...(journalId ? { lensJournalId: journalId } : {}),
          ...(noExits ? { noExits: true } : {}),
          ...(exactSl ? { slPrice: exactSl } : {}),
          ...(exactTp ? { tpPrice: exactTp } : {}),
        }),
      )
    }

    if (ev.onChain.safetyLabel === 'danger') {
      Alert.alert(
        'Danger token warning',
        `${ev.onChain.safetyReason ?? 'This token triggered high-risk safety flags.'}\n\nYou could lose all of this.`,
        [
          { style: 'cancel', text: 'Cancel' },
          { onPress: () => void proceed(), style: 'destructive', text: 'Buy anyway' },
        ],
      )
      return
    }

    void proceed()
  }

  async function preparePerp(ev: LensEvaluateResponse, isLimit: boolean) {
    if (!signedIn || !session) {
      router.push(ROUTES.start)
      return
    }
    const sizing = isLimit ? ev.limitSizing : ev.marketSizing
    if (!ev.asset.perpSymbol || !sizing?.ok || !sizing.marginUsd || !sizing.safeLeverage) {
      Alert.alert('Cannot build order', sizing?.reason ?? 'Check margin and stop loss levels.')
      return
    }
    const limitPrice = isLimit ? ev.math.entryRef : null
    if (isLimit && !limitPrice) return

    setBusyLabel(isLimit ? 'limit' : 'market')
    try {
      const quote = await buildOpen(session.token, {
        leverage: sizing.safeLeverage,
        ...(isLimit ? { limitPrice } : {}),
        marginUsd: Math.floor(sizing.marginUsd * 100) / 100,
        mode: perpMode,
        side: ev.draft.side,
        stopLoss: ev.draft.stopLoss,
        symbol: ev.asset.perpSymbol,
        takeProfit: ev.math.activeTarget,
      })
      setPendingEval({ ev, isLimit })
      setReceipt({
        kind: 'review',
        quote,
        side: ev.draft.side,
        stopLoss: ev.draft.stopLoss,
        symbol: ev.asset.perpSymbol,
        takeProfit: ev.math.activeTarget,
      })
    } catch (error) {
      if (error instanceof ApiError && error.code === 'not_registered') {
        Alert.alert('Turn on Phoenix perps first', error.message, [
          { style: 'cancel', text: 'Cancel' },
          { onPress: () => router.push(ROUTES.perps), text: 'Open Perps' },
        ])
      } else if (error instanceof ApiError && error.code === 'low_free') {
        Alert.alert('Add USDC to Phoenix', error.message, [
          { style: 'cancel', text: 'Cancel' },
          { onPress: () => router.push(ROUTES.perps), text: 'Deposit USDC' },
        ])
      } else {
        Alert.alert('Could not prepare order', error instanceof ApiError ? error.message : 'Please try again.')
      }
    } finally {
      setBusyLabel(null)
    }
  }

  async function confirmPerp(quote: PerpOpenQuote) {
    if (!session || !pendingEval) return
    const { ev, isLimit } = pendingEval
    setReceipt({ kind: 'signing', symbol: ev.asset.perpSymbol ?? ev.asset.symbol })
    try {
      const signed = await signOrderTransaction(quote.transaction, signTransactions)
      const res = await submitPerp(session.token, { requestId: quote.requestId, signedTransaction: signed })
      if (res.status !== 'success') {
        setReceipt(null)
        Alert.alert('Order did not confirm', res.message ?? 'Please check Perps and try again.')
        return
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      const sizing = isLimit ? ev.limitSizing : ev.marketSizing
      await recordLensJournal(session.token, {
        decision: isLimit ? 'limit' : 'confirmed',
        draft: ev.draft,
        mode: perpMode,
        openPractice: false,
        riskBudgetUsd: sizing?.effectiveRiskUsd ?? 10,
        txSignature: res.signature ?? undefined,
        venue: 'perp',
      }).catch(() => undefined)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['perp-account'] }),
        queryClient.invalidateQueries({ queryKey: ['lens-journal'] }),
      ])
      setReceipt({
        isLimit,
        kind: 'done',
        signature: res.signature,
        symbol: ev.asset.perpSymbol ?? ev.asset.symbol,
      })
    } catch (error) {
      if (isWalletCancel(error)) {
        // Silent return to review state on wallet cancel (CLAUDE.md §5).
        setReceipt({
          kind: 'review',
          quote,
          side: ev.draft.side,
          stopLoss: ev.draft.stopLoss,
          symbol: ev.asset.perpSymbol ?? ev.asset.symbol,
          takeProfit: ev.math.activeTarget,
        })
        return
      }
      setReceipt(null)
      Alert.alert('Transaction failed', error instanceof ApiError ? error.message : 'Please try again.')
    }
  }

  return {
    busyLabel,
    closeReceipt: () => {
      setReceipt(null)
      setPendingEval(null)
    },
    confirmPerp,
    onLimitExecute: (ev: LensEvaluateResponse) => {
      if (ev.asset.activeVenue === 'perp') void preparePerp(ev, true)
    },
    onMarketExecute: (ev: LensEvaluateResponse) => {
      if (ev.asset.activeVenue === 'perp') void preparePerp(ev, false)
      else openSpotReview(ev)
    },
    receipt,
  }
}
