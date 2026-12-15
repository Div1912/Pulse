import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { AlertTriangle, Check, ChevronDown, ScanLine, X } from 'lucide-react-native'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Linking, ScrollView, Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { notifyLocalTransaction } from '@/features/alerts/notifications'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { $practiceOn } from '@/features/practice/practice-store'
import { handleSearchQuery, recipientKind } from '@/features/send/recipient'
import {
  buildSend,
  fetchContacts,
  lookupHandle,
  lookupWallet,
  searchHandles,
  submitSend,
} from '@/features/send/send-api'
import { signOrderTransaction } from '@/features/swap/util/sign-order'
import { pressKey } from '@/features/trade/keypad-input'
import { TradeKeypad, type Shortcut } from '@/features/trade/trade-keypad'
import { isNoWalletFound, isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import type { SendQuote } from '@/shared/api/types'
import { formatTokenAmount, formatUsd, shortAddress, timeAgo } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { Avatar } from '@/shared/ui/avatar'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'
/** Kept back from a SOL "max" so the network fee still fits. */
const SOL_RESERVE = 0.002

type Asset = { balance: string; decimals: number; mint: string; symbol: string }
type Phase =
  | { kind: 'edit' }
  | { kind: 'review'; quote: SendQuote; confirmDanger: boolean }
  | { kind: 'signing' | 'sending'; quote: SendQuote }
  | {
      kind: 'done'
      quote: SendQuote
      signature: string | null
      status: 'success' | 'failed' | 'unknown'
      message: string | null
    }

/** Split a long address into 4-character groups, so a person can check it piece by piece. */
const grouped = (a: string) => a.match(/.{1,4}/g)?.join(' ') ?? a

/**
 * Send SOL or a token to a Pulse username (zack@pulse) or a wallet address. Also the pay step of Scan & Pay: a
 * scanned Solana Pay request opens this screen with the receiver, amount, token, references and memo filled in.
 */
const SIGN_TIMEOUT_MS = 120_000
class SignTimeout extends Error {}
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new SignTimeout('sign timeout')), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e: unknown) => {
        clearTimeout(t)
        reject(e instanceof Error ? e : new Error(String(e)))
      },
    )
  })
}

export function SendFeature() {
  const router = useRouter()
  const params = useLocalSearchParams<{
    amount?: string
    label?: string
    memo?: string
    mint?: string
    pay?: string
    references?: string
    to?: string
  }>()
  const session = useStore($session)
  const practiceOn = useStore($practiceOn)
  const queryClient = useQueryClient()
  const { signTransactions } = useMobileWallet()
  const wallet = session?.user.wallet ?? null
  const portfolio = usePortfolio(wallet)
  const pay = params.pay === '1'
  const references = useMemo(
    () => (params.references ? params.references.split(',').filter(Boolean) : []),
    [params.references],
  )

  const [to, setTo] = useState(params.to ?? '')
  const [typed, setTyped] = useState(params.amount ?? '')
  const [mint, setMint] = useState(params.mint ?? 'SOL')
  const [picking, setPicking] = useState(false)
  const [phase, setPhase] = useState<Phase>({ kind: 'edit' })
  const [error, setError] = useState<string | null>(null)
  const [building, setBuilding] = useState(false)
  // Each send attempt gets a number; a result that arrives after the person left it (Edit, or a timeout) is dropped.
  const attempt = useRef(0)

  const target = recipientKind(to)
  const searchPrefix = handleSearchQuery(to)
  const [debounced, setDebounced] = useState(target)
  const [debouncedSearch, setDebouncedSearch] = useState(searchPrefix)
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(recipientKind(to))
      setDebouncedSearch(handleSearchQuery(to))
    }, 220)
    return () => clearTimeout(t)
  }, [to])

  const lookup = useQuery({
    enabled: debounced !== null,
    gcTime: 0,
    queryFn: () => (debounced!.kind === 'handle' ? lookupHandle(debounced!.value) : lookupWallet(debounced!.value)),
    queryKey: ['send-lookup', debounced?.kind, debounced?.value],
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
    staleTime: 0,
  })
  const handleSuggestions = useQuery({
    enabled: !pay && debouncedSearch !== null,
    queryFn: () => searchHandles(debouncedSearch!),
    queryKey: ['send-handle-search', debouncedSearch],
    retry: 1,
    staleTime: 15_000,
  })
  const contacts = useQuery({
    enabled: session !== null && !session.user.local,
    queryFn: () => fetchContacts(session!.token),
    queryKey: ['send-contacts', wallet],
    staleTime: 60_000,
  })

  const assets = useMemo<Asset[]>(() => {
    const list: Asset[] = []
    for (const h of portfolio.data?.holdings ?? []) {
      const isSol = h.mint === WRAPPED_SOL
      const decimals = h.balance.split('.')[1]?.length ?? 0
      list.push({
        balance: h.balance,
        decimals: isSol ? 9 : Math.max(decimals, 6),
        mint: isSol ? 'SOL' : h.mint,
        symbol: isSol ? 'SOL' : h.symbol,
      })
    }
    if (!list.some((a) => a.mint === 'SOL')) list.unshift({ balance: '0', decimals: 9, mint: 'SOL', symbol: 'SOL' })
    if (mint !== 'SOL' && !list.some((a) => a.mint === mint))
      list.push({ balance: '0', decimals: 9, mint, symbol: shortAddress(mint) })
    return list
  }, [mint, portfolio.data])
  const asset = assets.find((a) => a.mint === mint) ?? assets[0]!

  // Only flag "not found" for a genuine 404 on the current typed handle (never stale errors or network blips).
  const lookupMatchesCurrent =
    target !== null && debounced !== null && target.kind === debounced.kind && target.value === debounced.value
  const lookupIs404 = lookup.error instanceof ApiError && lookup.error.status === 404
  const handleMissing =
    lookupMatchesCurrent && debounced.kind === 'handle' && !lookup.isFetching && lookup.isError && lookupIs404
  const lookupNetworkError =
    lookupMatchesCurrent && debounced.kind === 'handle' && !lookup.isFetching && lookup.isError && !lookupIs404
  const resolved = lookupMatchesCurrent && lookup.data ? lookup.data : null
  const resolvedName = resolved ? `${resolved.handle}@pulse` : null
  const suggestions = useMemo(() => {
    const list = handleSuggestions.data?.handles ?? []
    if (!resolved) return list
    return list.filter((h) => h.handle.toLowerCase() !== resolved.handle.toLowerCase())
  }, [handleSuggestions.data?.handles, resolved])
  const amountNum = Number(typed)
  const canReview = target !== null && !handleMissing && !lookupNetworkError && amountNum > 0 && !building

  function onShortcut(s: Shortcut) {
    if (s === 'CLEAR') return setTyped('')
    const bal = Number(asset.balance)
    const usable = asset.mint === 'SOL' ? Math.max(0, bal - SOL_RESERVE) : bal
    const pct = s === 'MAX' ? 1 : s === '75%' ? 0.75 : 0.5
    const v = Math.floor(usable * pct * 10 ** Math.min(asset.decimals, 6)) / 10 ** Math.min(asset.decimals, 6)
    setTyped(v > 0 ? String(v) : '')
  }

  async function review() {
    if (!session || !target) return
    setError(null)
    setBuilding(true)
    try {
      const quote = await buildSend(session.token, {
        amount: typed,
        memo: params.memo ?? null,
        mint: asset.mint,
        pay,
        references,
        to: target.kind === 'handle' ? `${target.value}@pulse` : target.value,
      })
      setPhase({ confirmDanger: false, kind: 'review', quote })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not prepare the send. Try again.')
    } finally {
      setBuilding(false)
    }
  }

  async function confirm(quote: SendQuote) {
    if (!session) return
    if (Date.now() > quote.expiresAt - 5_000) {
      setPhase({ kind: 'edit' })
      setError('That took a while, so the send expired. Review it again.')
      return
    }
    const mine = ++attempt.current
    try {
      setPhase({ kind: 'signing', quote })
      // A wallet app that never hands the signature back must not leave this screen waiting forever.
      const signed = await withTimeout(signOrderTransaction(quote.transaction, signTransactions), SIGN_TIMEOUT_MS)
      if (attempt.current !== mine) return
      setPhase({ kind: 'sending', quote })
      const result = await submitSend(session.token, { requestId: quote.requestId, signedTransaction: signed })
      if (attempt.current !== mine) return
      if (result.status === 'success') {
        void queryClient.invalidateQueries({ queryKey: ['portfolio'] })
        void queryClient.refetchQueries({ queryKey: ['portfolio'] })
        void queryClient.invalidateQueries({ queryKey: ['alerts'] })
        notifyLocalTransaction({
          actionLabel: 'View portfolio',
          body: `Your transfer of ${quote.amount} ${quote.symbol} to ${quote.toHandle ? `${quote.toHandle}@pulse` : shortAddress(quote.to)} has been confirmed on Solana.`,
          id: result.signature,
          mint: quote.mint,
          screen: 'portfolio',
          symbol: quote.symbol,
          title: `Sent ${quote.amount} ${quote.symbol}`,
        })
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      }
      setPhase({ kind: 'done', message: result.message, quote, signature: result.signature, status: result.status })
    } catch (e) {
      if (attempt.current !== mine) return
      if (e instanceof SignTimeout) {
        setError(
          'Your wallet did not answer in time. Nothing was sent; check your wallet history, then review and try again.',
        )
        return setPhase({ kind: 'edit' })
      }
      if (isWalletCancel(e)) return setPhase({ confirmDanger: false, kind: 'review', quote })
      setPhase({
        kind: 'done',
        message: isNoWalletFound(e)
          ? 'No wallet app was found on this phone.'
          : e instanceof ApiError
            ? e.message
            : 'Something went wrong. Check your wallet history before trying again.',
        quote,
        signature: null,
        status: 'failed',
      })
    }
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))
  if (!session || session.user.local) {
    return (
      <Screen>
        <Header onClose={close} title={pay ? 'Pay' : 'Send'} />
        <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
          <Text style={[text.title, { color: colors.text }]}>Sign in to send</Text>
          <Text style={[text.body, { color: colors.textMuted }]}>
            Your wallet signs every send. Pulse never holds your keys.
          </Text>
        </View>
        <PrimaryButton label="Sign up or sign in" onPress={() => router.replace(ROUTES.start)} />
      </Screen>
    )
  }

  if (practiceOn) {
    return (
      <Screen>
        <Header onClose={close} title={pay ? 'Pay' : 'Send'} />
        <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
          <Text style={[text.title, { color: colors.text }]}>Practice mode is on</Text>
          <Text style={[text.body, { color: colors.textMuted }]}>
            Sends and payments always move real money, so they are off while you practise. Turn Practice mode off in the
            menu to send.
          </Text>
        </View>
        <SecondaryButton label="Back" onPress={close} />
      </Screen>
    )
  }

  // ---- Result ----
  if (phase.kind === 'done') {
    const ok = phase.status === 'success'
    const q = phase.quote
    return (
      <Screen>
        <View style={{ alignItems: 'center', flex: 1, gap: 12, justifyContent: 'center' }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: ok ? colors.accentTint : colors.dangerBg,
              borderRadius: 36,
              height: 72,
              justifyContent: 'center',
              width: 72,
            }}
          >
            {ok ? <Check color={colors.accent} size={36} /> : <X color={colors.dangerFg} size={36} />}
          </View>
          <Text style={[text.title, { color: colors.text, textAlign: 'center' }]}>
            {ok
              ? `${pay ? 'Paid' : 'Sent'} ${formatTokenAmount(q.amount)} ${q.symbol}`
              : phase.status === 'unknown'
                ? 'Not confirmed yet'
                : 'Send did not go through'}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {ok ? `to ${q.toHandle ? `${q.toHandle}@pulse` : shortAddress(q.to, 6, 6)}` : (phase.message ?? '')}
          </Text>
          {phase.signature ? (
            <TextButton
              label={`View transaction ${shortAddress(phase.signature, 6, 6)}`}
              onPress={() => void Linking.openURL(`https://solscan.io/tx/${phase.signature}`)}
            />
          ) : null}
        </View>
        <PrimaryButton label="Done" onPress={() => router.replace(ROUTES.discover)} />
      </Screen>
    )
  }

  // ---- Review receipt ----
  if (phase.kind !== 'edit') {
    const q = phase.quote
    const busy = phase.kind === 'signing' || phase.kind === 'sending'
    const danger = q.lookAlike !== null
    const needsSecond = danger && phase.kind === 'review' && !phase.confirmDanger
    return (
      <Screen>
        <Header onClose={close} title={pay ? 'Review payment' : 'Review send'} />
        <ScrollView contentContainerStyle={{ gap: 20, paddingTop: 8 }} showsVerticalScrollIndicator={false}>
          {danger ? (
            <View style={{ backgroundColor: colors.dangerBg, borderRadius: radius.card, gap: 6, padding: 16 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <AlertTriangle color={colors.dangerFg} size={20} />
                <Text style={[text.bodyStrong, { color: colors.dangerFg }]}>This address imitates one you used</Text>
              </View>
              <Text style={[text.caption, { color: colors.dangerFg }]}>
                It starts and ends like {shortAddress(q.lookAlike!, 4, 4)} but is a different wallet. Scammers do this
                so you copy the wrong one. Check every character.
              </Text>
            </View>
          ) : q.firstTime ? (
            <View style={{ backgroundColor: colors.riskyBg, borderRadius: radius.card, padding: 14 }}>
              <Text style={[text.caption, { color: colors.riskyFg }]}>
                First time sending here. Sends can’t be undone, so check the receiver. For a big amount, send a small
                test first.
              </Text>
            </View>
          ) : null}
          <View style={{ gap: 4 }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>You send</Text>
            <Text style={[text.titleXl, tabular, { color: colors.text }]}>
              {formatTokenAmount(q.amount)} {q.symbol}
            </Text>
            {q.amountUsd !== null ? (
              <Text style={[text.caption, tabular, { color: colors.textFaint }]}>≈ {formatUsd(q.amountUsd)}</Text>
            ) : null}
          </View>
          <View style={{ gap: 6 }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>To</Text>
            {q.toHandle ? (
              <Text style={[text.bodyStrong, { color: colors.text }]}>{q.toHandle}@pulse</Text>
            ) : params.label ? (
              <Text style={[text.bodyStrong, { color: colors.text }]}>{params.label}</Text>
            ) : null}
            <Text selectable style={[text.body, tabular, { color: colors.textMuted }]}>
              {grouped(q.to)}
            </Text>
          </View>
          <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 12, paddingTop: 16 }}>
            <Row label="Network fee" value={`≈ ${q.networkFeeSol.toFixed(6)} SOL`} />
            {q.createsAccount ? <Row label="Includes" value={`Receiver’s ${q.symbol} account`} /> : null}
            <Row label="Pulse fee" value="$0.00" />
            {q.memo ? <Row label="Note" value={q.memo} /> : null}
          </View>
          {q.notes.map((n) => (
            <Text key={n} style={[text.caption, { color: colors.riskyFg }]}>
              {n}
            </Text>
          ))}
        </ScrollView>
        <View style={{ gap: 4 }}>
          <PrimaryButton
            label={
              phase.kind === 'signing'
                ? 'Waiting for your wallet…'
                : phase.kind === 'sending'
                  ? 'Sending…'
                  : needsSecond
                    ? 'I checked it, continue'
                    : `${pay ? 'Pay' : 'Send'} · confirm in wallet`
            }
            loading={busy}
            onPress={() => (needsSecond ? setPhase({ ...phase, confirmDanger: true }) : void confirm(q))}
          />
          <TextButton
            label={phase.kind === 'signing' ? 'Cancel' : 'Edit'}
            onPress={() => {
              // Leaving while the wallet is open: a late answer from it is ignored.
              if (phase.kind === 'signing') attempt.current++
              setPhase({ kind: 'edit' })
            }}
          />
        </View>
      </Screen>
    )
  }

  // ---- Edit: who and how much ----
  return (
    <Screen>
      <Header onClose={close} title={pay ? 'Pay' : 'Send'} />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ backgroundColor: colors.surface, borderRadius: radius.group, gap: 10, padding: 16 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.bodyStrong, { color: colors.text }]}>To</Text>
            {pay ? null : (
              <AppPressable
                accessibilityLabel="Scan a QR code"
                onPress={() => router.replace(ROUTES.scan)}
                style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}
              >
                <ScanLine color={colors.accent} size={18} />
                <Text style={[text.label, { color: colors.accent }]}>Scan</Text>
              </AppPressable>
            )}
          </View>
          <TextInput
            accessibilityLabel="Receiver"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!pay}
            onChangeText={setTo}
            placeholder="name@pulse or wallet address"
            placeholderTextColor={colors.textFaint}
            style={[
              text.body,
              {
                backgroundColor: colors.surface2,
                borderRadius: radius.button,
                color: colors.text,
                height: 52,
                paddingHorizontal: 16,
              },
            ]}
            value={to}
          />
          {target && (!lookupMatchesCurrent || lookup.isFetching) ? (
            <PulseLoader color={colors.textMuted} size="small" />
          ) : null}
          {resolvedName && resolved ? (
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <Avatar name={resolved.handle} size={32} />
              <View style={{ flex: 1 }}>
                <Text style={[text.bodyStrong, { color: colors.text }]}>{resolvedName}</Text>
                <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                  {shortAddress(resolved.wallet, 6, 6)}
                </Text>
              </View>
              <Check color={colors.accent} size={18} />
            </View>
          ) : handleMissing ? (
            <Text style={[text.caption, { color: colors.dangerFg }]}>No one has {debounced?.value}@pulse.</Text>
          ) : lookupNetworkError ? (
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.caption, { color: colors.riskyFg }]}>Could not verify handle right now.</Text>
              <TextButton label="Try again" onPress={() => void lookup.refetch()} />
            </View>
          ) : target?.kind === 'address' && lookupMatchesCurrent && !lookup.isFetching ? (
            <Text style={[text.caption, { color: colors.textMuted }]}>Wallet address · no Pulse ID</Text>
          ) : null}
          {!pay && suggestions.length > 0 && !resolved ? (
            <View style={{ gap: 4 }}>
              <Text style={[text.caption, { color: colors.textFaint }]}>
                {handleMissing ? 'Did you mean' : 'Matching Pulse IDs'}
              </Text>
              {suggestions.map((s) => (
                <AppPressable
                  key={s.wallet}
                  onPress={() => {
                    const nextTo = `${s.handle}@pulse`
                    setTo(nextTo)
                    setDebounced({ kind: 'handle', value: s.handle.toLowerCase() })
                    setDebouncedSearch(s.handle.toLowerCase())
                    queryClient.setQueryData(['send-lookup', 'handle', s.handle.toLowerCase()], s)
                  }}
                  style={{ alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 44 }}
                >
                  <Avatar name={s.handle} size={28} />
                  <View style={{ flex: 1 }}>
                    <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>{s.handle}@pulse</Text>
                    <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                      {shortAddress(s.wallet, 6, 6)}
                    </Text>
                  </View>
                </AppPressable>
              ))}
            </View>
          ) : null}
          {!to && (contacts.data?.contacts.length ?? 0) > 0 ? (
            <View style={{ gap: 4 }}>
              <Text style={[text.caption, { color: colors.textFaint }]}>Recent</Text>
              {contacts.data!.contacts.slice(0, 4).map((c) => (
                <AppPressable
                  key={c.wallet}
                  onPress={() => setTo(c.handle ? `${c.handle}@pulse` : c.wallet)}
                  style={{ alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 44 }}
                >
                  <Avatar name={c.handle ?? c.wallet} size={28} />
                  <Text style={[text.body, { color: colors.text, flex: 1 }]}>
                    {c.handle ? `${c.handle}@pulse` : shortAddress(c.wallet, 6, 6)}
                  </Text>
                  <Text style={[text.caption, { color: colors.textFaint }]}>
                    {timeAgo(new Date(c.lastAt).toISOString())}
                  </Text>
                </AppPressable>
              ))}
            </View>
          ) : null}
        </View>

        <View style={{ backgroundColor: colors.surface, borderRadius: radius.group, gap: 10, padding: 16 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppPressable
              accessibilityLabel="Choose token"
              disabled={pay && !!params.mint}
              onPress={() => setPicking((p) => !p)}
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface2,
                borderRadius: radius.pill,
                flexDirection: 'row',
                gap: 6,
                height: 44,
                paddingHorizontal: 14,
              }}
            >
              <Text style={[text.bodyStrong, { color: colors.text }]}>{asset.symbol}</Text>
              {pay && params.mint ? null : <ChevronDown color={colors.textMuted} size={16} />}
            </AppPressable>
            <Text
              style={[tabular, { color: typed ? colors.text : colors.textFaint, fontFamily: fonts.bold, fontSize: 34 }]}
            >
              {typed || '0'}
            </Text>
          </View>
          <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
            Balance {formatTokenAmount(asset.balance)} {asset.symbol}
          </Text>
          {picking ? (
            <View style={{ gap: 2 }}>
              {assets.map((a) => (
                <AppPressable
                  key={a.mint}
                  onPress={() => {
                    setMint(a.mint)
                    setPicking(false)
                    setTyped('')
                  }}
                  style={{ flexDirection: 'row', justifyContent: 'space-between', minHeight: 44, alignItems: 'center' }}
                >
                  <Text style={[text.body, { color: a.mint === asset.mint ? colors.accent : colors.text }]}>
                    {a.symbol}
                  </Text>
                  <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                    {formatTokenAmount(a.balance)}
                  </Text>
                </AppPressable>
              ))}
            </View>
          ) : null}
          {params.memo ? <Text style={[text.caption, { color: colors.textMuted }]}>Note: {params.memo}</Text> : null}
        </View>

        <View style={{ flex: 1 }} />
        {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}
        {pay && params.amount ? null : (
          <TradeKeypad
            disabledShortcuts={Number(asset.balance) <= 0}
            onKey={(k) => setTyped((t) => pressKey(t, k, Math.min(asset.decimals, 9)))}
            onShortcut={onShortcut}
          />
        )}
        <PrimaryButton
          disabled={!canReview}
          label={
            building
              ? 'Preparing…'
              : target === null
                ? 'Enter who to send to'
                : amountNum > 0
                  ? 'Review'
                  : 'Enter Amount'
          }
          loading={building}
          onPress={() => void review()}
        />
      </ScrollView>
    </Screen>
  )
}

function Header({ onClose, title }: { onClose: () => void; title: string }) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
      <Text style={[text.headline, { color: colors.text }]}>{title}</Text>
      <AppPressable
        accessibilityLabel="Close"
        onPress={onClose}
        style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
      >
        <X color={colors.text} size={24} />
      </AppPressable>
    </View>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 16, justifyContent: 'space-between' }}>
      <Text style={[text.body, { color: colors.textMuted }]}>{label}</Text>
      <Text numberOfLines={2} style={[text.body, tabular, { color: colors.text, flexShrink: 1, textAlign: 'right' }]}>
        {value}
      </Text>
    </View>
  )
}
