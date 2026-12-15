import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Inbox, Laptop, Share2, Trash2 } from 'lucide-react-native'
import { useState } from 'react'
import { ScrollView, Share, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { api, ApiError } from '@/shared/api/client'
import type { LensInboxItem, LensInboxResponse, LensInboxStatus, PulseLinkPairResponse } from '@/shared/api/types'
import { timeAgo } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { GlassSurface } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

function statusTone(status: LensInboxStatus) {
  if (status === 'new') return { bg: colors.accentTint, fg: colors.accent, label: 'New' }
  if (status === 'watching') return { bg: colors.cyanTint, fg: colors.cyan, label: 'Watching' }
  if (status === 'traded') return { bg: colors.safeBg, fg: colors.safeFg, label: 'Traded' }
  if (status === 'expired') return { bg: colors.unknownBg, fg: colors.textFaint, label: 'Expired' }
  return { bg: colors.unknownBg, fg: colors.textMuted, label: 'Skipped' }
}

/** Pulse Link (Desktop -> Phone) pairing + Lens Inbox (C5 + C6). */
export function LensInboxFeature() {
  const router = useRouter()
  const session = useStore($session)
  const client = useQueryClient()
  const token = session && !session.user.local ? session.token : null
  const [pair, setPair] = useState<PulseLinkPairResponse | null>(null)
  const [pairError, setPairError] = useState<string | null>(null)

  const inboxQuery = useQuery({
    enabled: token !== null,
    queryFn: () => api<LensInboxResponse>('/inbox', { token: token! }),
    queryKey: ['lens-inbox'],
    refetchInterval: 15_000,
    staleTime: 8_000,
  })

  const createPair = useMutation({
    mutationFn: () => api<PulseLinkPairResponse>('/link/pair', { method: 'POST', token: token! }),
    onError: (e) => setPairError(e instanceof ApiError ? e.message : 'Could not create desktop link.'),
    onSuccess: (res) => {
      setPairError(null)
      setPair(res)
    },
  })

  const revokePair = useMutation({
    mutationFn: () => api('/link/pair', { method: 'DELETE', token: token! }),
    onSuccess: () => setPair(null),
  })

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: LensInboxStatus }) =>
      api(`/inbox/${encodeURIComponent(id)}`, { body: { status }, method: 'PATCH', token: token! }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['lens-inbox'] }),
  })

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.lens))
  const items = inboxQuery.data?.items ?? []

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, marginLeft: -12, minHeight: 50 }}>
        <BackButton onPress={back} />
        <Text style={[text.title, { color: colors.text, fontSize: 22, lineHeight: 28 }]}>Desktop Link & Inbox</Text>
      </View>

      {!token ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 10, justifyContent: 'center', paddingHorizontal: 20 }}>
          <Laptop color={colors.accent} size={28} />
          <Text style={[text.headline, { color: colors.text, textAlign: 'center' }]}>Send setups from desktop</Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            Sign in to generate a private 10-minute Pulse Link for your laptop browser and receive links in your Lens
            Inbox.
          </Text>
          <PrimaryButton label="Sign in" onPress={() => router.push(ROUTES.start)} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ gap: 14, paddingBottom: 32, paddingTop: 6 }}
          showsVerticalScrollIndicator={false}
        >
          {/* C5 Pulse Link card */}
          <GlassSurface radius={20} style={{ gap: 12, padding: 16 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
              <Laptop color={colors.accent} size={18} />
              <Text style={[text.bodyStrong, { color: colors.text, fontSize: 15 }]}>Pulse Link (Desktop → Phone)</Text>
            </View>
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Open this one-time link on your computer to paste any CA, DexScreener / Birdeye / pump.fun URL, or trade
              call straight to your phone. No wallet data is ever shown on desktop.
            </Text>

            {pair ? (
              <View style={{ gap: 10 }}>
                <View
                  style={{
                    backgroundColor: colors.surface2,
                    borderColor: colors.accentTint,
                    borderRadius: 14,
                    borderWidth: 1,
                    gap: 4,
                    padding: 12,
                  }}
                >
                  <Text style={[text.micro, { color: colors.textMuted }]}>Pairing code (valid 10 min)</Text>
                  <Text selectable style={[text.headline, tabular, { color: colors.accent, letterSpacing: 2 }]}>
                    {pair.code}
                  </Text>
                  <Text numberOfLines={2} selectable style={[text.micro, { color: colors.textMuted }]}>
                    {pair.url}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      icon={<Share2 color={colors.accentInk} size={16} />}
                      label="Share link"
                      onPress={() =>
                        void Share.share({
                          message: `Open on desktop to send Solana links & calls to Pulse: ${pair.url}`,
                          url: pair.url,
                        })
                      }
                    />
                  </View>
                  <SecondaryButton
                    disabled={revokePair.isPending}
                    icon={<Trash2 color={colors.textMuted} size={15} />}
                    label="Revoke"
                    onPress={() => revokePair.mutate()}
                  />
                </View>
              </View>
            ) : (
              <PrimaryButton
                label="Generate desktop link"
                loading={createPair.isPending}
                onPress={() => createPair.mutate()}
              />
            )}
            {pairError ? <Text style={[text.caption, { color: colors.dangerFg }]}>{pairError}</Text> : null}
          </GlassSurface>

          {/* C6 Lens Inbox */}
          <View style={{ gap: 8 }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingHorizontal: 2,
              }}
            >
              <Text style={[text.micro, { color: colors.textMuted }]}>Lens Inbox ({items.length})</Text>
              <TextButton label="Refresh" onPress={() => void inboxQuery.refetch()} />
            </View>

            {inboxQuery.isPending ? (
              <View style={{ alignItems: 'center', paddingVertical: 24 }}>
                <PulseLoader color={colors.accent} />
              </View>
            ) : items.length === 0 ? (
              <GlassSurface radius={18} style={{ alignItems: 'center', gap: 6, padding: 20 }}>
                <Inbox color={colors.textMuted} size={22} />
                <Text style={[text.bodyStrong, { color: colors.text }]}>Inbox is empty</Text>
                <Text style={[text.caption, { color: colors.textMuted, textAlign: 'center' }]}>
                  Links and calls sent from your desktop browser appear here for 48 hours.
                </Text>
              </GlassSurface>
            ) : (
              items.map((item: LensInboxItem) => {
                const badge = statusTone(item.status)
                return (
                  <GlassSurface key={item.id} radius={18} style={{ gap: 10, padding: 14 }}>
                    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                      <View
                        style={{
                          backgroundColor: badge.bg,
                          borderRadius: radius.pill,
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                        }}
                      >
                        <Text style={[text.micro, { color: badge.fg, fontFamily: fonts.semibold }]}>{badge.label}</Text>
                      </View>
                      <Text style={[text.micro, { color: colors.textFaint }]}>
                        {timeAgo(new Date(item.createdAt).toISOString())}
                      </Text>
                    </View>
                    <Text numberOfLines={3} style={[text.body, { color: colors.text, fontSize: 13.5 }]}>
                      {item.rawText}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <AppPressable
                        onPress={() => {
                          setStatus.mutate({ id: item.id, status: 'watching' })
                          router.push(ROUTES.lensText(item.rawText))
                        }}
                        style={{
                          alignItems: 'center',
                          backgroundColor: colors.accentTint,
                          borderRadius: 10,
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                        }}
                      >
                        <Text style={[text.micro, { color: colors.accent, fontFamily: fonts.semibold }]}>
                          Open in Lens
                        </Text>
                      </AppPressable>
                      {item.mint ? (
                        <AppPressable
                          onPress={() => router.push(ROUTES.token(item.mint!))}
                          style={{
                            alignItems: 'center',
                            backgroundColor: colors.surface2,
                            borderRadius: 10,
                            paddingHorizontal: 12,
                            paddingVertical: 7,
                          }}
                        >
                          <Text style={[text.micro, { color: colors.text }]}>Open token</Text>
                        </AppPressable>
                      ) : null}
                      {item.status !== 'skipped' ? (
                        <AppPressable
                          onPress={() => setStatus.mutate({ id: item.id, status: 'skipped' })}
                          style={{ alignItems: 'center', paddingHorizontal: 8, paddingVertical: 7 }}
                        >
                          <Text style={[text.micro, { color: colors.textFaint }]}>Skip</Text>
                        </AppPressable>
                      ) : null}
                    </View>
                  </GlassSurface>
                )
              })
            )}
          </View>
        </ScrollView>
      )}
    </Screen>
  )
}
