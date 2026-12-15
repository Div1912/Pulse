import * as Haptics from 'expo-haptics'
import {
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react-native'
import { useState } from 'react'
import { FlatList, Linking, Platform, Text, TextInput, View } from 'react-native'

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
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { glass, Sheen } from '@/shared/ui/glass'
import { GlassModal } from '@/shared/ui/glass-modal'
import { useGuestGate } from '@/shared/ui/guest-gate'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const PULSE_PROGRAM_SOLSCAN = 'https://solscan.io/account/8jRXSkudijqt99sZXUPJVgjckoW7RniYMEjqxjq9vhw7?cluster=devnet'
const txUrl = (sig: string, devnet: boolean) => `https://solscan.io/tx/${sig}${devnet ? '?cluster=devnet' : ''}`
const shortSig = (sig: string) => `${sig.slice(0, 6)}…${sig.slice(-6)}`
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
  disputed: 'Under dispute',
  locked: 'Live',
  open: 'Open',
  resolved: 'Settled',
  settling: 'Settling',
  voided: 'Refunded',
}

function DevnetWalletCard({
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
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: 'rgba(97,238,129,0.28)',
          borderRadius: radius.card,
          borderWidth: 1,
          gap: 10,
          overflow: 'hidden',
          padding: 14,
        },
        glass.shadow,
      ]}
    >
      <Sheen strength={0.14} />

      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10 }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: colors.accentTint,
              borderColor: 'rgba(97,238,129,0.32)',
              borderRadius: 14,
              borderWidth: 1,
              height: 42,
              justifyContent: 'center',
              width: 42,
            }}
          >
            <Wallet color={colors.accent} size={20} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
              <Text style={[text.micro, { color: colors.textMuted }]}>Test USDC</Text>
              <View
                style={{
                  backgroundColor: colors.accentTint,
                  borderRadius: radius.pill,
                  paddingHorizontal: 6,
                  paddingVertical: 1.5,
                }}
              >
                <Text style={[text.micro, { color: colors.accent, fontSize: 9.5, fontWeight: '700' }]}>DEVNET</Text>
              </View>
            </View>
            <Text style={[text.title, tabular, { color: colors.text, fontSize: 22, lineHeight: 26 }]}>
              {signedIn ? (balance ? formatUsd(balance.testUsdc) : '—') : 'Sign in to stake'}
            </Text>
          </View>
        </View>

        {signedIn && balance?.faucetAvailable !== false ? (
          <AppPressable
            accessibilityLabel="Get $100 free Test USDC"
            disabled={claiming}
            onPress={onClaim}
            style={{
              alignItems: 'center',
              backgroundColor: colors.accent,
              borderRadius: radius.pill,
              flexDirection: 'row',
              gap: 6,
              justifyContent: 'center',
              minHeight: 40,
              opacity: claiming ? 0.65 : 1,
              paddingHorizontal: 14,
            }}
          >
            <Sparkles color={colors.accentInk} size={14} />
            <Text style={[text.label, { color: colors.accentInk, fontWeight: '700' }]}>
              {claiming ? 'Minting…' : '+$100 Free'}
            </Text>
          </AppPressable>
        ) : null}
      </View>

      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: 5 }}>
          <ShieldCheck color={colors.accent} size={13} />
          <Text numberOfLines={1} style={[text.micro, { color: colors.textFaint, flex: 1 }]}>
            Same Pulse wallet · zero switching · on-chain vault
          </Text>
        </View>
        <AppPressable
          accessibilityLabel="View vault contract on Solscan"
          onPress={() => void Linking.openURL(lastTxUrl ?? PULSE_PROGRAM_SOLSCAN)}
          style={{ alignItems: 'center', flexDirection: 'row', gap: 3, marginLeft: 8 }}
        >
          <Text style={[text.micro, { color: colors.accent }]}>{lastTxUrl ? 'Last tx' : 'Solscan'}</Text>
          <ExternalLink color={colors.accent} size={11} />
        </AppPressable>
      </View>

      {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}
    </View>
  )
}

/** Pulse Exclusive: on-chain parimutuel pools powered by live Pyth & CoinGecko prices. Winners share the losing pool. */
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
          actionLabel: 'Solscan',
          body: `+$${res.mintedUsd} Test USDC minted on Devnet · Balance ${formatUsd(res.testUsdc)}`,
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
      <View style={{ gap: 14, marginTop: 8 }}>
        {devnet ? (
          <DevnetWalletCard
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
              ? 'Pulse Exclusive markets are not live yet.'
              : 'No Pulse markets right now. New battles open automatically every hour.'}
        </Text>
      </View>
    )
  }

  return (
    <>
      <FlatList
        contentContainerStyle={{ gap: 14, paddingBottom: 28 }}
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
              <DevnetWalletCard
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
                  backgroundColor: 'rgba(97,238,129,0.09)',
                  borderColor: 'rgba(97,238,129,0.38)',
                  borderRadius: radius.card,
                  borderWidth: 1,
                  gap: 8,
                  padding: 14,
                }}
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    <CheckCircle2 color={colors.up} size={18} />
                    <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
                      {`Staked ${formatUsd(receipt.amountUsd)} on ${receipt.label}`}
                    </Text>
                  </View>
                  <AppPressable
                    accessibilityLabel="View stake on Solscan"
                    onPress={() => void Linking.openURL(receipt.url)}
                    style={{
                      alignItems: 'center',
                      backgroundColor: colors.accent,
                      borderRadius: radius.pill,
                      flexDirection: 'row',
                      gap: 4,
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                    }}
                  >
                    <Text style={[text.micro, { color: colors.accentInk, fontWeight: '700' }]}>Solscan</Text>
                    <ExternalLink color={colors.accentInk} size={11} />
                  </AppPressable>
                </View>
                <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
                  {`Confirmed on-chain (${devnet ? 'Devnet' : 'Mainnet'}) · tx ${shortSig(receipt.signature)}`}
                </Text>
              </View>
            ) : null}
            {mine.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Text style={[text.micro, { color: colors.textMuted, letterSpacing: 0.6 }]}>YOUR ACTIVE STAKES</Text>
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
                              actionLabel: 'Solscan',
                              body: `${p.question} · ${formatUsd(p.amountUsd)} sent back to your wallet`,
                              cluster: devnet ? 'devnet' : 'mainnet',
                              id: sig,
                              mint: 'PREDICT',
                              screen: 'predict',
                              symbol: 'USDC',
                              title: p.state === 'refund' ? 'Refund claimed on-chain' : 'Payout claimed on-chain',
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
              actionLabel: 'Solscan',
              body: `${pick.market.question} · Confirmed on-chain · Fee 0.000005 SOL`,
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

  const badgeIcon =
    market.kind === 'battle' ? (
      <Swords color={colors.accent} size={12} />
    ) : market.kind === 'target' ? (
      <Target color={colors.riskyFg} size={12} />
    ) : (
      <Sparkles color={colors.accent} size={12} />
    )
  const badgeLabel = market.kind === 'battle' ? 'BATTLE' : market.kind === 'target' ? 'PRICE TARGET' : 'EXCLUSIVE'
  const badgeBg = market.kind === 'target' ? colors.riskyBg : colors.accentTint
  const badgeFg = market.kind === 'target' ? colors.riskyFg : colors.accent

  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
          borderRadius: radius.card,
          borderWidth: 1,
          gap: 12,
          overflow: 'hidden',
          padding: 16,
        },
        glass.shadow,
      ]}
    >
      <Sheen strength={0.1} />

      {/* Top Row: Token Logos + Type Badge + Pool */}
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          {headerSymbols.length > 0 ? (
            <View style={{ flexDirection: 'row' }}>
              {headerSymbols.map((sym, i) => (
                <View
                  key={sym}
                  style={{
                    borderColor: colors.surface,
                    borderRadius: 18,
                    borderWidth: 2,
                    marginLeft: i === 0 ? 0 : -10,
                  }}
                >
                  <TokenAvatar imageUrl={logoOf(sym)} size={30} symbol={sym} />
                </View>
              ))}
            </View>
          ) : null}
          <View
            style={{
              alignItems: 'center',
              backgroundColor: badgeBg,
              borderRadius: radius.pill,
              flexDirection: 'row',
              gap: 5,
              paddingHorizontal: 9,
              paddingVertical: 4,
            }}
          >
            {badgeIcon}
            <Text style={[text.micro, { color: badgeFg, fontWeight: '700', letterSpacing: 0.4 }]}>{badgeLabel}</Text>
          </View>
        </View>

        <View
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderColor: colors.hairline,
            borderRadius: radius.pill,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 5,
            paddingHorizontal: 9,
            paddingVertical: 4,
          }}
        >
          <Coins color={colors.textMuted} size={12} />
          <Text style={[text.micro, tabular, { color: colors.text }]}>{formatUsd(market.totalUsd)}</Text>
        </View>
      </View>

      {/* Question + Countdown */}
      <View style={{ gap: 4 }}>
        <Text style={[text.headline, { color: colors.text, fontSize: 15.5, lineHeight: 21 }]}>{market.question}</Text>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
          <Clock color={open ? colors.accent : colors.textMuted} size={12} />
          <Text style={[text.caption, { color: open ? colors.accent : colors.textMuted }]}>
            {[PHASE[market.phase], when].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>

      {/* Outcomes: 2-column visual cards for 2-way battles/Yes-No, sleek rows with avatars for 3+ outcomes */}
      {isTwoWay ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {market.outcomes.map((o, idx) => {
            const sym = inferSymbol(market, idx)
            const won = market.winner === o.index
            const isYes = isYesNo && idx === 0
            const isNo = isYesNo && idx === 1
            const accent = won ? colors.up : isYes ? colors.up : isNo ? colors.down : colors.accent
            const tint = isYes ? 'rgba(92,232,135,0.08)' : isNo ? 'rgba(248,98,116,0.08)' : colors.surface2
            const border = won
              ? colors.up
              : isYes
                ? 'rgba(92,232,135,0.34)'
                : isNo
                  ? 'rgba(248,98,116,0.34)'
                  : colors.hairline
            return (
              <AppPressable
                accessibilityLabel={`Back ${o.label}`}
                disabled={!open}
                key={o.index}
                onPress={() => onPick(o.index)}
                style={{
                  backgroundColor: tint,
                  borderColor: border,
                  borderRadius: 16,
                  borderWidth: 1,
                  gap: 10,
                  padding: 12,
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  {sym ? (
                    <TokenAvatar imageUrl={logoOf(sym)} size={30} symbol={sym} />
                  ) : isYes ? (
                    <View
                      style={{
                        alignItems: 'center',
                        backgroundColor: colors.safeBg,
                        borderRadius: 14,
                        height: 28,
                        justifyContent: 'center',
                        width: 28,
                      }}
                    >
                      <TrendingUp color={colors.up} size={15} />
                    </View>
                  ) : (
                    <View
                      style={{
                        alignItems: 'center',
                        backgroundColor: colors.dangerBg,
                        borderRadius: 14,
                        height: 28,
                        justifyContent: 'center',
                        width: 28,
                      }}
                    >
                      <TrendingDown color={colors.down} size={15} />
                    </View>
                  )}
                  <View
                    style={{
                      backgroundColor: colors.bg,
                      borderRadius: radius.pill,
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                    }}
                  >
                    <Text style={[text.micro, tabular, { color: accent, fontWeight: '700' }]}>
                      {o.payoutPerDollar === null ? 'Stake' : `${o.payoutPerDollar.toFixed(2)}x`}
                    </Text>
                  </View>
                </View>

                <View style={{ gap: 5 }}>
                  <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
                    {won ? `${o.label} ✓` : o.label}
                  </Text>
                  <View style={{ backgroundColor: colors.bg, borderRadius: 3, height: 4, overflow: 'hidden' }}>
                    <View
                      style={{
                        backgroundColor: accent,
                        height: 4,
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
        <View style={{ gap: 8 }}>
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
                  borderColor: won ? colors.up : colors.hairline,
                  borderRadius: 14,
                  borderWidth: 1,
                  gap: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                    {sym ? <TokenAvatar imageUrl={logoOf(sym)} size={26} symbol={sym} /> : null}
                    <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
                      {won ? `${o.label} ✓` : o.label}
                    </Text>
                  </View>
                  <View
                    style={{
                      backgroundColor: colors.bg,
                      borderRadius: radius.pill,
                      paddingHorizontal: 9,
                      paddingVertical: 3,
                    }}
                  >
                    <Text style={[text.micro, tabular, { color: colors.accent, fontWeight: '700' }]}>
                      {o.payoutPerDollar === null ? 'Stake' : `${o.payoutPerDollar.toFixed(2)}x`}
                    </Text>
                  </View>
                </View>
                <View style={{ backgroundColor: colors.bg, borderRadius: 3, height: 4, overflow: 'hidden' }}>
                  <View
                    style={{
                      backgroundColor: colors.accent,
                      height: 4,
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

const AMOUNTS: readonly Choice<number>[] = [5, 10, 25, 50].map((n) => ({ id: String(n), label: `$${n}`, value: n }))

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
    <GlassModal
      eyebrow="Pulse Exclusive · On-Chain Vault"
      onClose={onClose}
      showClose
      subtitle={market.question}
      title={`Back ${o?.label ?? ''}`}
      tone="accent"
      visible
    >
      <View style={{ gap: 14 }}>
        {/* Selected outcome + Balance strip */}
        <View
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderColor: colors.hairline,
            borderRadius: 14,
            borderWidth: 1,
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: 12,
            paddingVertical: 10,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            {sym ? (
              <TokenAvatar imageUrl={logoOf(sym)} size={26} symbol={sym} />
            ) : (
              <Wallet color={colors.accent} size={18} />
            )}
            <Text style={[text.caption, { color: colors.textMuted }]}>Available Test USDC</Text>
          </View>
          <Text style={[text.bodyStrong, tabular, { color: needsFunds ? colors.riskyFg : colors.accent }]}>
            {formatUsd(testUsdc)}
          </Text>
        </View>

        <ChoiceChips
          choices={AMOUNTS}
          onChange={(v) => {
            setCustom('')
            setPreset(v)
          }}
          value={typed === null ? preset : -1}
        />

        <TextInput
          accessibilityLabel="Custom stake in dollars"
          keyboardType="decimal-pad"
          onChangeText={(v) => setCustom(v.replace(',', '.').replace(/[^0-9.]/g, ''))}
          placeholder="Or type custom amount ($)"
          placeholderTextColor={colors.textFaint}
          style={[
            text.body,
            tabular,
            {
              backgroundColor: '#15171C',
              borderColor: glass.edgeSubtle,
              borderRadius: radius.button,
              borderWidth: 1,
              color: colors.text,
              height: 48,
              paddingHorizontal: 14,
            },
          ]}
          value={custom}
        />

        {estimate !== null ? (
          <View
            style={{
              backgroundColor: 'rgba(97,238,129,0.06)',
              borderColor: 'rgba(97,238,129,0.2)',
              borderRadius: 14,
              borderWidth: 1,
              gap: 4,
              padding: 12,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.caption, { color: colors.textMuted }]}>Est. payout if wins</Text>
              <Text style={[text.bodyStrong, tabular, { color: colors.up }]}>{formatUsd(estimate)}</Text>
            </View>
            <Text style={[text.micro, { color: colors.textFaint }]}>
              Locked in on-chain vault PDA · changes as more players join.
            </Text>
          </View>
        ) : null}

        {error ? <Text style={[text.body, { color: colors.dangerFg }]}>{error}</Text> : null}

        {needsFunds ? (
          <PrimaryButton
            label={claiming ? 'Minting $100 Test USDC…' : 'Get $100 free Test USDC'}
            loading={claiming}
            onPress={onClaim}
          />
        ) : (
          <PrimaryButton
            disabled={!ok}
            label={`Stake ${formatUsd(ok ? amount : 0)} Test USDC`}
            loading={busy}
            onPress={() => void go()}
          />
        )}
      </View>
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
        borderColor: position.state === 'won' ? 'rgba(97,238,129,0.4)' : colors.hairline,
        borderRadius: radius.card,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 12,
        padding: 14,
      }}
    >
      {sym ? (
        <TokenAvatar imageUrl={logoOf(sym)} size={34} symbol={sym} />
      ) : (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: colors.accentTint,
            borderRadius: 17,
            height: 34,
            justifyContent: 'center',
            width: 34,
          }}
        >
          <Trophy color={colors.accent} size={16} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
          {`${position.outcomeLabel} · ${formatUsd(position.stakeUsd)}`}
        </Text>
        <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
          {`${STATE[position.state]}${position.state === 'lost' ? '' : ` ${formatUsd(position.amountUsd)}`} · ${position.question}`}
        </Text>
      </View>
      {action ? (
        <SecondaryButton
          disabled={busy}
          label={action}
          onPress={onSettle}
          style={{ height: 40, paddingHorizontal: 14 }}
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
          <Text style={[text.micro, { color: colors.accent }]}>Solscan</Text>
          <ExternalLink color={colors.accent} size={11} />
        </AppPressable>
      )}
    </View>
  )
}
