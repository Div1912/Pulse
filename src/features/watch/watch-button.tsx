import { useRouter } from 'expo-router'
import { Lock } from 'lucide-react-native'
import { Alert, Text } from 'react-native'

import { useWatch } from '@/features/watch/use-watch'
import { ApiError } from '@/shared/api/client'
import type { WatchTargetKind } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

/** One-tap lock-screen Watch trigger for a live perp, practice perp, spot position, or Skip & Track setup. */
export function WatchTogglePill({ kind, targetId }: { kind: WatchTargetKind; targetId: string }) {
  const router = useRouter()
  const { query, signedIn, start } = useWatch()
  if (!signedIn) return null

  const active = query.data?.active.find((w) => w.target.kind === kind && w.target.targetId === targetId)

  function onPress() {
    if (active) {
      router.push(ROUTES.watch)
      return
    }
    start.mutate(
      { durationMin: 60, kind, targetId },
      {
        onError: (e) =>
          Alert.alert('Couldn’t start Trade Watch', e instanceof ApiError ? e.message : 'Open Trade Watch to select.'),
      },
    )
  }

  return (
    <AppPressable
      accessibilityLabel={active ? 'Open Trade Watch' : 'Watch on lock screen'}
      disabled={start.isPending}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: active ? colors.accentTint : colors.surface2,
        borderColor: active ? 'rgba(97,238,129,0.35)' : 'rgba(255,255,255,0.10)',
        borderRadius: radius.pill,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 5,
        paddingHorizontal: 10,
        paddingVertical: 5,
      }}
    >
      <Lock color={active ? colors.accent : colors.textMuted} size={12} />
      <Text style={[text.micro, { color: active ? colors.accent : colors.textMuted, fontFamily: fonts.semibold }]}>
        {active ? 'Watching' : 'Watch 1h'}
      </Text>
    </AppPressable>
  )
}
