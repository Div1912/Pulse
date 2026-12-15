import * as Haptics from 'expo-haptics'
import { CheckCircle2, Clock, ExternalLink, TrendingDown, TrendingUp, Trophy, Wallet, X } from 'lucide-react-native'
import { useState } from 'react'
import { FlatList, Linking, Platform, ScrollView, Text, TextInput, View } from 'react-native'

import { notifyLocalTransaction } from '@/features/alerts/notifications'
import { usePulseMarkets } from '@/features/predict/data-access/pulse-api'
import { closesIn } from '@/features/predict/ui/predict-ui-global'
import { isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import type { PulseBalanceResponse, PulseMarketView, PulsePositionView } from '@/shared/api/types'
import { formatUsd } from '@/shared/format'
import { kv } from '@/shared/storage'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { useGuestGate } from '@/shared/ui/guest-gate'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const PULSE_PROGRAM_SOLSCAN = 'https://solscan.io/account/8jRXSkudijqt99sZXUPJVgjckoW7RniYMEjqxjq9vhw7?cluster=devnet'
const txUrl = (sig: string, devnet: boolean) => `https://solscan.io/tx/${sig}${devnet ? '?cluster=devnet' : ''}`
const txKey = (marketId: string, outcome: number) => `pulse.stake.tx.${marketId}.${outcome}`

interface StakeReceipt {
  amountUsd: number
  label: string
  question: string
  signature: string
  url: string
}

/** Verified CoinGecko logos for Pulse Exclusive tokens (instant render, zero flicker). */
const TOKEN_LOGOS: Record<string, string> = {
  BONK: 'https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1696527587',
  BTC: 'https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png?1696501400',
  ETH: 'https://coin-images.coingecko.com/coins/images/279/large/ethereum.png?1696501628',
  JUP: 'https://coin-images.coingecko.com/coins/images/34188/large/jup.png?1704266489',
  SOL: 'https://coin-images.coingecko.com/coins/images/4128/large/solana.png?1718769756',
  SUI: 'https://coin-images.coingecko.com/coins/images/26375/large/sui-ocean-square.png?1727791290',
  WIF: 'https://coin-images.coingecko.com/coins/images/33566/large/dogwifhat.jpg?1702499428',
}

function logoOf(symbol?: string | null): string | null {
  if (!symbol) return null
  return TOKEN_LOGOS[symbol.trim().toUpperCase()] ?? null
}

function inferSymbol(market: PulseMarketView, outcomeIndex: number): string | null {
  if (market.symbols[outcomeIndex]) return market.symbols[outcomeIndex]!
  const label = market.outcomes[outcomeIndex]?.label ?? ''
  for (const sym of Object.keys(TOKEN_LOGOS)) {
    if (new RegExp(`\\b${sym}\\b`, 'i').test(label)) return sym
  }
  return null
}

function inferHeaderSymbols(market: PulseMarketView): string[] {
  if (market.symbols.length > 0) return market.symbols
  const found: string[] = []
  for (const sym of Object.keys(TOKEN_LOGOS)) {
    if (new RegExp(`\\b${sym}\\b`, 'i').test(market.question)) found.push(sym)
  }
  return found.slice(0, 3)
}

const PHASE: Record<PulseMarketView['phase'], string> = {
  disputed: 'Disputed',
  locked: 'Live',
  open: 'Open',
  resolved: 'Settled',
  settling: 'Settling',
  voided: 'Refunded',
}

function DevnetWalletBar({
  balance,
  claiming,
  error,
  lastTxUrl,
  onClaim,
  signedIn,
}: {
  balance: PulseBalanceResponse | undefined
  claiming: boolean
  error: string | null
  lastTxUrl: string | null
  onClaim: () => void
  signedIn: boolean
}) {
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.hairline,
        borderRadius: 16,
        borderWidth: 1,
        gap: 8,
        paddingHorizontal: 14,
        paddingVertical: 12,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <Text style={[text.micro, { color: colors.textMuted }]}>Test USDC</Text>
            <Text style={[text.micro, { color: colors.textFaint }]}>· Devnet</Text>
          </View>
          <Text style={[text.title, tabular, { color: colors.text, fontSize: 22, lineHeight: 26 }]}>
            {signedIn ? (balance ? formatUsd(balance.testUsdc) : '—') : 'Sign in to stake'}
          </Text>
        </View>

        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <AppPressable
            accessibilityLabel="View vault on Solscan"
            onPress={() => void Linking.openURL(lastTxUrl ?? PULSE_PROGRAM_SOLSCAN)}
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface2,
              borderColor: colors.hairline,
              borderRadius: radius.pill,
              borderWidth: 1,
              height: 36,
              justifyContent: 'center',
              width: 36,
            }}
          >
            <ExternalLink color={colors.textMuted} size={15} />
          </AppPressable>

          {signedIn && balance?.faucetAvailable !== false ? (
            <AppPressable
              accessibilityLabel="Get $100 free Test USDC"
              disabled={claiming}
              onPress={onClaim}
              style={{
                alignItems: 'center',
                backgroundColor: 'rgba(255,255,255,0.1)',
                borderColor: 'rgba(255,255,255,0.16)',
                borderRadius: radius.pill,
                borderWidth: 1,
                height: 36,
                justifyContent: 'center',
                opacity: claiming ? 0.55 : 1,
                paddingHorizontal: 13,
              }}
            >
              <Text style={[text.micro, { color: colors.text, fontWeight: '600' }]}>
                {claiming ? 'Minting…' : '+ $100'}
              </Text>
            </AppPressable>
          ) : null}
        </View>
      </View>

      {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}
    </View>
  )
}

/** Pulse pools: on-chain parimutuel battles & targets settled via live Pyth/CoinGecko prices. */
export function PredictFeaturePulse() {
  const { balance, faucet, markets, positions, settle, signedIn, stake } = usePulseMarkets()
  const { gate, open: openGate } = useGuestGate()
  const [pick, setPick] = useState<{ market: PulseMarketView; outcome: number } | null>(null)
  const [receipt, setReceipt] = useState<StakeReceipt | null>(null)
  const [faucetError, setFaucetError] = useState<string | null>(null)
  const [faucetUrl, setFaucetUrl] = useState<string | null>(null)
  const data = markets.data
  const devnet = data?.cluster === 'devnet'
  const mine = (positions.data?.positions ?? []).filter((p) => p.state !== 'paid')

  const claimFree = () => {
    setFaucetError(null)
    faucet.mutate(undefined, {
      onError: (err) => setFaucetError(err instanceof ApiError ? err.message : 'Could not mint Test USDC right now.'),
      onSuccess: (res) => {
        setFaucetUrl(res.explorerUrl)
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        notifyLocalTransaction({
          actionLabel: 'View on Solscan',
          body: `Minted $${res.mintedUsd} Test USDC to your wallet on Solana Devnet. Your new balance is ${formatUsd(res.testUsdc)}.`,
          cluster: 'devnet',
          id: res.signature,
          mint: 'PREDICT',
          screen: 'predict',
          symbol: 'USDC',
          title: `Received $${res.mintedUsd} Test USDC`,
          tone: 'received',
          url: res.explorerUrl,
        })
      },
    })
  }

  if (markets.isPending)
    return (
      <View style={{ alignItems: 'center', marginTop: 28 }}>
        <PulseLoader color={colors.accent} />
      </View>
    )

  if (!data?.live || data.markets.length === 0) {
    return (
      <View style={{ gap: 14, marginTop: 4 }}>
        {devnet ? (
          <DevnetWalletBar
            balance={balance.data}
            claiming={faucet.isPending}
            error={faucetError}
            lastTxUrl={faucetUrl}
            onClaim={claimFree}
            signedIn={signedIn}
          />
        ) : null}
        <Text style={[text.body, { color: colors.textMuted, marginTop: 12, textAlign: 'center' }]}>
          {markets.error instanceof ApiError
            ? markets.error.message
            : !data?.live
              ? 'Pulse pools are not live yet.'
              : 'No active pools right now.'}
        </Text>
      </View>
    )
  }

  return (
    <>
      <FlatList
        contentContainerStyle={{ gap: 12, paddingBottom: 28 }}
        data={data.markets}
        initialNumToRender={6}
        keyExtractor={(m) => m.id}
        maxToRenderPerBatch={6}
        overScrollMode="never"
        removeClippedSubviews={Platform.OS === 'android'}
        windowSize={7}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            {devnet ? (
              <DevnetWalletBar
                balance={balance.data}
                claiming={faucet.isPending}
                error={faucetError}
                lastTxUrl={faucetUrl}
                onClaim={claimFree}
                signedIn={signedIn}
              />
            ) : null}

            {receipt ? (
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.surface,
                  borderColor: 'rgba(97,238,129,0.28)',
                  borderRadius: 14,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: 10,
                  justifyContent: 'space-between',
                  paddingHorizontal: 13,
                  paddingVertical: 11,
                }}
              >
                <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8 }}>
                  <CheckCircle2 color={colors.up} size={16} />
                  <Text numberOfLines={1} style={[text.caption, { color: colors.text, flex: 1, fontWeight: '600' }]}>
                    {`Staked ${formatUsd(receipt.amountUsd)} on ${receipt.label}`}
                  </Text>
                </View>
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                  <AppPressable
                    accessibilityLabel="View stake on Solscan"
                    onPress={() => void Linking.openURL(receipt.url)}
                    style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}
                  >
                    <Text style={[text.micro, { color: colors.up, fontWeight: '600' }]}>Solscan</Text>
                    <ExternalLink color={colors.up} size={11} />
                  </AppPressable>
                  <AppPressable accessibilityLabel="Dismiss receipt" onPress={() => setReceipt(null)}>
                    <X color={colors.textFaint} size={14} />
                  </AppPressable>
                </View>
              </View>
            ) : null}

            {mine.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Text style={[text.label, { color: colors.textMuted, paddingHorizontal: 2 }]}>Active stakes</Text>
                {mine.map((p) => (
                  <MyPosition
                    busy={settle.isPending}
                    devnet={devnet}
                    key={`${p.marketId}:${p.outcome}`}
                    onSettle={() =>
                      settle.mutate(
                        { marketId: p.marketId, outcome: p.outcome },
                        {
                          onSuccess: (sig) => {
                            const url = txUrl(sig, devnet)
                            notifyLocalTransaction({
                              actionLabel: 'View on Solscan',
                              body: `${formatUsd(p.amountUsd)} from "${p.question}" has been sent back to your wallet.`,
                              cluster: devnet ? 'devnet' : 'mainnet',
                              id: sig,
                              mint: 'PREDICT',
                              screen: 'predict',
                              symbol: 'USDC',
                              title: p.state === 'refund' ? 'Refund claimed' : 'Payout claimed',
                              tone: 'received',
                              url,
                            })
                          },
                        },
                      )
                    }
                    position={p}
                  />
                ))}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <MarketCard
            market={item}
            onPick={(outcome) => (signedIn ? setPick({ market: item, outcome }) : openGate())}
          />
        )}
        showsVerticalScrollIndicator={false}
      />
      {pick ? (
        <StakeSheet
          balance={balance.data}
          claiming={faucet.isPending}
          key={`${pick.market.id}:${pick.outcome}`}
          market={pick.market}
          onClaim={claimFree}
          onClose={() => setPick(null)}
          onStake={async (amountUsd) => {
            const sig = await stake.mutateAsync({ amountUsd, marketId: pick.market.id, outcome: pick.outcome })
            kv.set(txKey(pick.market.id, pick.outcome), sig)
            const url = txUrl(sig, devnet)
            const label = pick.market.outcomes[pick.outcome]?.label ?? 'Outcome'
            setFaucetUrl(url)
            setReceipt({
              amountUsd,
              label,
              question: pick.market.question,
              signature: sig,
              url,
            })
            notifyLocalTransaction({
              actionLabel: 'View on Solscan',
              body: `Your ${formatUsd(amountUsd)} stake on ${label} for "${pick.market.question}" is confirmed with a 0.000005 SOL network fee.`,
              cluster: devnet ? 'devnet' : 'mainnet',
              id: sig,
              mint: 'PREDICT',
              screen: 'predict',
              symbol: 'USDC',
              title: `Staked ${formatUsd(amountUsd)} on ${label}`,
              tone: 'predict',
              url,
            })
            return sig
          }}
          outcome={pick.outcome}
        />
      ) : null}
      {gate}
    </>
  )
}

function MarketCard({ market, onPick }: { market: PulseMarketView; onPick: (outcome: number) => void }) {
  const open = market.phase === 'open'
  const when =
    market.phase === 'open'
      ? closesIn(market.lockTs * 1000)
      : market.phase === 'locked'
        ? closesIn(market.endTs * 1000)?.replace('Closes', 'Ends')
        : null
  const headerSymbols = inferHeaderSymbols(market)
  const isTwoWay = market.outcomes.length === 2
  const isYesNo =
    isTwoWay && market.outcomes[0]?.label.toLowerCase() === 'yes' && market.outcomes[1]?.label.toLowerCase() === 'no'

  const typeLabel = market.kind === 'battle' ? 'Battle' : market.kind === 'target' ? 'Price target' : 'Pool'

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.hairline,
        borderRadius: 18,
        borderWidth: 1,
        gap: 12,
        padding: 15,
      }}
    >
      {/* Top Row: Avatars + Clean Type/Status + Pool */}
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 9 }}>
          {headerSymbols.length > 0 ? (
            <View style={{ flexDirection: 'row' }}>
              {headerSymbols.map((sym, i) => (
                <View
                  key={sym}
                  style={{
                    borderColor: colors.surface,
                    borderRadius: 16,
                    borderWidth: 2,
                    marginLeft: i === 0 ? 0 : -9,
                  }}
                >
                  <TokenAvatar imageUrl={logoOf(sym)} size={26} symbol={sym} />
                </View>
              ))}
            </View>
          ) : null}
          <Text style={[text.micro, { color: colors.textMuted, fontWeight: '600' }]}>{typeLabel}</Text>
        </View>

        <Text style={[text.micro, tabular, { color: colors.textMuted }]}>{`${formatUsd(market.totalUsd)} pool`}</Text>
      </View>

      {/* Question + Countdown */}
      <View style={{ gap: 4 }}>
        <Text style={[text.bodyStrong, { color: colors.text, fontSize: 15, lineHeight: 21 }]}>{market.question}</Text>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 5 }}>
          <Clock color={open ? colors.textMuted : colors.textFaint} size={12} />
          <Text style={[text.micro, { color: open ? colors.textMuted : colors.textFaint }]}>
            {[PHASE[market.phase], when].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>

      {/* Outcomes */}
      {isTwoWay ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {market.outcomes.map((o, idx) => {
            const sym = inferSymbol(market, idx)
            const won = market.winner === o.index
            const isYes = isYesNo && idx === 0
            const isNo = isYesNo && idx === 1
            const accent = won ? colors.up : isYes ? colors.up : isNo ? colors.down : colors.text
            const barColor = won ? colors.up : isYes ? colors.up : isNo ? colors.down : colors.accent
            return (
              <AppPressable
                accessibilityLabel={`Back ${o.label}`}
                disabled={!open}
                key={o.index}
                onPress={() => onPick(o.index)}
                style={{
                  backgroundColor: colors.surface2,
                  borderColor: won ? 'rgba(92,232,135,0.4)' : colors.hairline,
                  borderRadius: 14,
                  borderWidth: 1,
                  gap: 9,
                  padding: 12,
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  {sym ? (
                    <TokenAvatar imageUrl={logoOf(sym)} size={26} symbol={sym} />
                  ) : isYes ? (
                    <TrendingUp color={colors.up} size={17} />
                  ) : (
                    <TrendingDown color={colors.down} size={17} />
                  )}
                  <Text style={[text.micro, tabular, { color: accent, fontWeight: '700' }]}>
                    {o.payoutPerDollar === null ? 'Stake' : `${o.payoutPerDollar.toFixed(2)}×`}
                  </Text>
                </View>

                <View style={{ gap: 6 }}>
                  <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, fontSize: 13.5 }]}>
                    {won ? `${o.label} ✓` : o.label}
                  </Text>
                  <View
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.06)',
                      borderRadius: 3,
                      height: 3,
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        backgroundColor: barColor,
                        height: 3,
                        width: `${Math.max(o.share > 0 ? 8 : 0, Math.round(o.share * 100))}%`,
                      }}
                    />
                  </View>
                </View>
              </AppPressable>
            )
          })}
        </View>
      ) : (
        <View style={{ gap: 6 }}>
          {market.outcomes.map((o, idx) => {
            const sym = inferSymbol(market, idx)
            const won = market.winner === o.index
            return (
              <AppPressable
                accessibilityLabel={`Back ${o.label}`}
                disabled={!open}
                key={o.index}
                onPress={() => onPick(o.index)}
                style={{
                  backgroundColor: colors.surface2,
                  borderColor: won ? 'rgba(92,232,135,0.4)' : colors.hairline,
                  borderRadius: 14,
                  borderWidth: 1,
                  gap: 7,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 9 }}>
                    {sym ? <TokenAvatar imageUrl={logoOf(sym)} size={24} symbol={sym} /> : null}
                    <Text style={[text.bodyStrong, { color: colors.text, fontSize: 13.5 }]}>
                      {won ? `${o.label} ✓` : o.label}
                    </Text>
                  </View>
                  <Text style={[text.micro, tabular, { color: won ? colors.up : colors.text, fontWeight: '600' }]}>
                    {o.payoutPerDollar === null ? 'Stake' : `${o.payoutPerDollar.toFixed(2)}×`}
                  </Text>
                </View>
                <View
                  style={{ backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 3, height: 3, overflow: 'hidden' }}
                >
                  <View
                    style={{
                      backgroundColor: won ? colors.up : colors.accent,
                      height: 3,
                      width: `${Math.max(o.share > 0 ? 6 : 0, Math.round(o.share * 100))}%`,
                    }}
                  />
                </View>
              </AppPressable>
            )
          })}
        </View>
      )}
    </View>
  )
}

const AMOUNTS = [5, 10, 25, 50] as const

function StakeSheet({
  balance,
  claiming,
  market,
  onClaim,
  onClose,
  onStake,
  outcome,
}: {
  balance: PulseBalanceResponse | undefined
  claiming: boolean
  market: PulseMarketView
  onClaim: () => void
  onClose: () => void
  onStake: (amountUsd: number) => Promise<unknown>
  outcome: number
}) {
  const [preset, setPreset] = useState(10)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const o = market.outcomes[outcome]
  const sym = inferSymbol(market, outcome)
  const typed = custom.trim() === '' ? null : Number(custom)
  const amount = typed ?? preset
  const ok = Number.isFinite(amount) && amount > 0
  const fee = market.feeBps / 10_000
  const mine = (o?.totalUsd ?? 0) + amount
  const losing = market.totalUsd - (o?.totalUsd ?? 0)
  const estimate = ok && o ? amount + (amount / mine) * losing * (1 - fee) : null
  const testUsdc = balance?.testUsdc ?? 0
  const needsFunds = balance?.faucetAvailable && ok && testUsdc + 0.0001 < amount

  async function go() {
    setBusy(true)
    setError(null)
    try {
      await onStake(amount)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      onClose()
    } catch (e) {
      if (isWalletCancel(e)) return
      setError(e instanceof ApiError ? e.message : 'Could not stake. Check your balance and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassModal onClose={onClose} showClose subtitle={market.question} title={`Back ${o?.label ?? ''}`} visible>
      <ScrollView
        contentContainerStyle={{ gap: 14 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 1 }}
      >
        <View
          style={{
            alignItems: 'center',
            backgroundColor: 'rgba(255,255,255,0.035)',
            borderColor: 'rgba(255,255,255,0.08)',
            borderRadius: 14,
            borderWidth: 1,
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: 13,
            paddingVertical: 11,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            {sym ? (
              <TokenAvatar imageUrl={logoOf(sym)} size={24} symbol={sym} />
            ) : (
              <Wallet color={colors.textMuted} size={16} />
            )}
            <Text style={[text.caption, { color: colors.textMuted }]}>Available</Text>
          </View>
          <Text style={[text.bodyStrong, tabular, { color: needsFunds ? colors.riskyFg : colors.text }]}>
            {formatUsd(testUsdc)}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', gap: 6 }}>
          {AMOUNTS.map((n) => {
            const active = typed === null && preset === n
            return (
              <AppPressable
                key={n}
                accessibilityLabel={`$${n}`}
                onPress={() => {
                  setCustom('')
                  setPreset(n)
                }}
                style={{
                  alignItems: 'center',
                  backgroundColor: active ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.03)',
                  borderColor: active ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)',
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingVertical: 10,
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <Text
                  style={[text.bodyStrong, tabular, { color: active ? colors.text : colors.textMuted, fontSize: 13.5 }]}
                >
                  {`$${n}`}
                </Text>
              </AppPressable>
            )
          })}
        </View>

        <TextInput
          accessibilityLabel="Custom stake in dollars"
          keyboardType="decimal-pad"
          onChangeText={(v) => setCustom(v.replace(',', '.').replace(/[^0-9.]/g, ''))}
          placeholder="Custom amount ($)"
          placeholderTextColor={colors.textFaint}
          style={[
            text.body,
            tabular,
            {
              backgroundColor: 'rgba(255,255,255,0.035)',
              borderColor: 'rgba(255,255,255,0.1)',
              borderRadius: 14,
              borderWidth: 1,
              color: colors.text,
              height: 46,
              paddingHorizontal: 14,
            },
          ]}
          value={custom}
        />

        {estimate !== null ? (
          <View
            style={{
              alignItems: 'center',
              backgroundColor: 'rgba(255,255,255,0.035)',
              borderColor: 'rgba(255,255,255,0.08)',
              borderRadius: 14,
              borderWidth: 1,
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingHorizontal: 13,
              paddingVertical: 11,
            }}
          >
            <Text style={[text.caption, { color: colors.textMuted }]}>Est. payout if wins</Text>
            <Text style={[text.bodyStrong, tabular, { color: colors.up }]}>{formatUsd(estimate)}</Text>
          </View>
        ) : null}

        {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}

        {needsFunds ? (
          <PrimaryButton label={claiming ? 'Minting…' : 'Get $100 Test USDC'} loading={claiming} onPress={onClaim} />
        ) : (
          <PrimaryButton
            disabled={!ok}
            label={`Stake ${formatUsd(ok ? amount : 0)}`}
            loading={busy}
            onPress={() => void go()}
          />
        )}
      </ScrollView>
    </GlassModal>
  )
}

const STATE: Record<PulsePositionView['state'], string> = {
  lost: 'Lost',
  open: 'Est. payout',
  paid: 'Paid',
  refund: 'Refund ready',
  won: 'Won',
}

function MyPosition({
  busy,
  devnet,
  onSettle,
  position,
}: {
  busy: boolean
  devnet: boolean
  onSettle: () => void
  position: PulsePositionView
}) {
  const action = position.state === 'won' ? 'Claim' : position.state === 'refund' ? 'Refund' : null
  const sym = Object.keys(TOKEN_LOGOS).find((s) => new RegExp(`\\b${s}\\b`, 'i').test(position.outcomeLabel)) ?? null
  const savedSig = kv.getString(txKey(position.marketId, position.outcome)) ?? null
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderColor: position.state === 'won' ? 'rgba(97,238,129,0.34)' : colors.hairline,
        borderRadius: 16,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 12,
        padding: 13,
      }}
    >
      {sym ? (
        <TokenAvatar imageUrl={logoOf(sym)} size={32} symbol={sym} />
      ) : (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderRadius: 16,
            height: 32,
            justifyContent: 'center',
            width: 32,
          }}
        >
          <Trophy color={colors.textMuted} size={15} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
          {`${position.outcomeLabel} · ${formatUsd(position.stakeUsd)}`}
        </Text>
        <Text numberOfLines={1} style={[text.micro, tabular, { color: colors.textMuted }]}>
          {`${STATE[position.state]}${position.state === 'lost' ? '' : ` ${formatUsd(position.amountUsd)}`} · ${position.question}`}
        </Text>
      </View>
      {action ? (
        <SecondaryButton
          disabled={busy}
          label={action}
          onPress={onSettle}
          style={{ borderRadius: radius.pill, height: 36, paddingHorizontal: 14 }}
        />
      ) : (
        <AppPressable
          accessibilityLabel="View stake on Solscan"
          onPress={() => void Linking.openURL(savedSig ? txUrl(savedSig, devnet) : PULSE_PROGRAM_SOLSCAN)}
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderColor: colors.hairline,
            borderRadius: radius.pill,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 4,
            paddingHorizontal: 10,
            paddingVertical: 6,
          }}
        >
          <Text style={[text.micro, { color: colors.textMuted }]}>Solscan</Text>
          <ExternalLink color={colors.textMuted} size={11} />
        </AppPressable>
      )}
    </View>
  )
}
