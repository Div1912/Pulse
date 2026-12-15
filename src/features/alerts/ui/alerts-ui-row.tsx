import { CheckCircle2, Sparkles, TrendingDown, Wallet } from 'lucide-react-native'
import { Text, View } from 'react-native'

import type { AlertItem } from '@/shared/api/types'
import { timeAgo } from '@/shared/format'
import { colors, fonts, radius, text } from '@/shared/tokens'
import { glass, Sheen } from '@/shared/ui/glass'
import { GlassButton } from '@/shared/ui/glass-button'
import { AppPressable } from '@/shared/ui/pressable'

/** Frosted notification card with glowing status orb and Liquid Glass quick actions. */
export function AlertRow({
  alert,
  onBuy,
  onPress,
  onSell,
}: {
  alert: AlertItem
  onBuy: () => void
  onPress: () => void
  onSell: (percent: 50 | 100) => void
}) {
  const followed = alert.type === 'followed_buy'
  const summary = alert.type === 'morning_summary'
  const perp = alert.type === 'perp_funding'
  const lens = alert.type === 'lens_outcome'
  const tx = alert.type === 'transaction'
  const orbColor = summary ? colors.cyan : followed ? colors.violet : perp || lens || tx ? colors.accent : colors.down
  const orbTint = summary
    ? colors.cyanTint
    : followed
      ? colors.violetTint
      : perp || lens || tx
        ? colors.accentTint
        : colors.downTint
  const Icon = tx ? CheckCircle2 : summary || lens ? Sparkles : followed ? Wallet : TrendingDown

  return (
    <View
      style={[
        {
          backgroundColor: glass.fillCard,
          borderColor: alert.read ? glass.edgeSubtle : `${orbColor}55`,
          borderRadius: 22,
          borderWidth: 1,
          gap: 12,
          marginBottom: 10,
          overflow: 'hidden',
          padding: 15,
        },
        glass.shadow,
      ]}
    >
      <Sheen strength={0.16} />
      <AppPressable
        accessibilityLabel={`${alert.title}. ${alert.caption}`}
        onPress={onPress}
        style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 12 }}
      >
        <View
          style={{
            alignItems: 'center',
            backgroundColor: orbTint,
            borderColor: `${orbColor}44`,
            borderRadius: 14,
            borderWidth: 1,
            height: 40,
            justifyContent: 'center',
            width: 40,
          }}
        >
          <Icon color={orbColor} size={18} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' }}>
            <Text numberOfLines={2} style={[text.bodyStrong, { color: colors.text, flex: 1 }]}>
              {alert.title}
            </Text>
            {!alert.read ? (
              <View
                style={{
                  backgroundColor: colors.accent,
                  borderRadius: 5,
                  height: 8,
                  shadowColor: colors.accent,
                  shadowOpacity: 0.8,
                  shadowRadius: 6,
                  width: 8,
                }}
              />
            ) : null}
          </View>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {alert.caption} · <Text style={{ color: colors.textFaint }}>{timeAgo(alert.createdAt)}</Text>
          </Text>
        </View>
      </AppPressable>

      <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 52 }}>
        {tx ? (
          <ActionPill
            label={
              alert.mint === 'PERPS'
                ? 'Open perps'
                : alert.mint === 'PREDICT'
                  ? 'Open Predict'
                  : alert.mint === 'VERSUS'
                    ? 'Open Versus'
                    : 'View in history'
            }
            onPress={onPress}
            primary
          />
        ) : summary ? (
          <ActionPill label="Open portfolio" onPress={onPress} />
        ) : lens ? (
          <ActionPill label="Open Trade Lens" onPress={onPress} primary />
        ) : perp ? (
          <ActionPill label="Open perps" onPress={onPress} primary />
        ) : followed ? (
          <>
            {alert.label === 'danger' ? null : <ActionPill label="Buy $20" onPress={onBuy} primary />}
            <ActionPill label={alert.label === 'danger' ? 'View (Danger)' : 'View'} onPress={onPress} />
          </>
        ) : (
          <>
            <ActionPill label="Sell half" onPress={() => onSell(50)} />
            <ActionPill label="Sell all" onPress={() => onSell(100)} />
          </>
        )}
      </View>
    </View>
  )
}

function ActionPill({ label, onPress, primary = false }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <GlassButton
      blur={!primary}
      label={label}
      labelStyle={{ fontFamily: fonts.semibold, fontSize: 12.5 }}
      onPress={onPress}
      style={{ borderRadius: radius.pill, height: 36, paddingHorizontal: 14 }}
      variant={primary ? 'primary' : 'pill'}
    />
  )
}
