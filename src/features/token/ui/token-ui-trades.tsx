import { useQuery } from '@tanstack/react-query'
import { ActivityIndicator, Text, View } from 'react-native'

import { api } from '@/shared/api/client'
import type { TokenTradesResponse } from '@/shared/api/types'
import { formatUsdPrice, shortAddress } from '@/shared/format'
import { colors, fonts, tabular, text } from '@/shared/tokens'
import { GlassSurface } from '@/shared/ui/glass'

function ageLabel(at: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - at) / 1000))
  if (diffSec < 60) return `${diffSec}s`
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`
  return `${Math.floor(diffSec / 86400)}d`
}

function compactUsd(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return '—'
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`
  return `$${n.toFixed(0)}`
}

/** Recent on-chain buys & sells on a Solana token with smart-wallet badges (R3). */
export function TokenTrades({ mint }: { mint: string }) {
  const query = useQuery({
    queryFn: () => api<TokenTradesResponse>(`/tokens/${encodeURIComponent(mint)}/trades`),
    queryKey: ['token-trades', mint],
    refetchInterval: 15_000,
    retry: 1,
    staleTime: 10_000,
  })

  const trades = query.data?.trades.slice(0, 12) ?? []

  return (
    <GlassSurface radius={18} style={{ gap: 10, padding: 15 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.bodyStrong, { color: colors.text, fontSize: 15 }]}>Recent trades</Text>
        <Text style={[text.micro, { color: colors.textFaint }]}>On-chain · 15s refresh</Text>
      </View>

      {query.isPending ? (
        <View style={{ alignItems: 'center', paddingVertical: 14 }}>
          <ActivityIndicator color={colors.accent} size="small" />
        </View>
      ) : query.isError ? (
        <Text style={[text.caption, { color: colors.textMuted }]}>Recent trades are temporarily unavailable.</Text>
      ) : trades.length === 0 ? (
        <Text style={[text.caption, { color: colors.textMuted }]}>No recent trades reported for this pool.</Text>
      ) : (
        <View style={{ gap: 8 }}>
          {trades.map((tr, idx) => {
            const isBuy = tr.side === 'buy'
            const sideColor = isBuy ? colors.up : colors.down
            return (
              <View
                key={`${tr.txHash}-${tr.at}-${idx}`}
                style={{
                  alignItems: 'center',
                  borderTopColor: colors.hairline,
                  borderTopWidth: 1,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingTop: 8,
                }}
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                  <View
                    style={{
                      backgroundColor: sideColor + '22',
                      borderRadius: 6,
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                    }}
                  >
                    <Text style={[text.micro, { color: sideColor, fontFamily: fonts.semibold }]}>
                      {isBuy ? 'BUY' : 'SELL'}
                    </Text>
                  </View>
                  <View>
                    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                      <Text style={[text.label, tabular, { color: colors.text }]}>{compactUsd(tr.volumeUsd)}</Text>
                      {tr.smart ? (
                        <View
                          style={{
                            backgroundColor: colors.accentTint,
                            borderRadius: 6,
                            paddingHorizontal: 5,
                            paddingVertical: 1,
                          }}
                        >
                          <Text style={[text.micro, { color: colors.accent, fontSize: 10 }]}>Smart</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[text.micro, { color: colors.textMuted }]}>{shortAddress(tr.wallet)}</Text>
                  </View>
                </View>

                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[text.micro, tabular, { color: colors.text }]}>
                    {tr.priceUsd !== null ? formatUsdPrice(String(tr.priceUsd)) : '—'}
                  </Text>
                  <Text style={[text.micro, tabular, { color: colors.textFaint }]}>{ageLabel(tr.at)} ago</Text>
                </View>
              </View>
            )
          })}
        </View>
      )}
    </GlassSurface>
  )
}
