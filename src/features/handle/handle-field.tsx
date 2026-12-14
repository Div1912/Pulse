import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { checkHandle } from '@/features/auth/auth-api'
import { $session } from '@/features/auth/session-store'
import { colors, fonts, radius, text } from '@/shared/tokens'
import { PulseLoader } from '@/shared/ui/pulse-loader'

/** "Zack@Pulse " → "zack" (same rule as the server). */
export const normalizeHandle = (input: string) =>
  input
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/@pulse$/, '')

export type HandleState = { name: string; status: 'empty' | 'checking' | 'ok' | 'bad' | 'same' }

/**
 * Type a Pulse username. Shows "@pulse" after the text and checks with the server (after a short pause) whether the
 * name is free. `onState` reports the name and whether it can be saved.
 */
export function HandleField({ current, onState }: { current?: string | null; onState: (state: HandleState) => void }) {
  const session = useStore($session)
  const [input, setInput] = useState(current ?? '')
  const [debounced, setDebounced] = useState(normalizeHandle(current ?? ''))
  const name = normalizeHandle(input)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(name), 400)
    return () => clearTimeout(t)
  }, [name])

  const same = !!current && name === current
  const check = useQuery({
    enabled: debounced.length > 0 && !same,
    queryFn: () => checkHandle(debounced, session?.token),
    queryKey: ['handle-check', debounced],
    retry: false,
    staleTime: 10_000,
  })

  const waiting = name !== debounced || check.isFetching
  const status: HandleState['status'] =
    name.length === 0 ? 'empty' : same ? 'same' : waiting ? 'checking' : check.data?.available ? 'ok' : 'bad'

  useEffect(() => onState({ name, status }), [name, onState, status])

  const message =
    status === 'ok'
      ? `${name}@pulse is yours to take`
      : status === 'bad'
        ? (check.data?.reason ?? (check.isError ? 'Could not check right now. Try again.' : ''))
        : status === 'same'
          ? 'This is your Pulse ID'
          : 'Letters, numbers, . and _ · 3 to 20 characters'

  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: colors.surface2,
          borderColor: status === 'ok' ? colors.accent : status === 'bad' ? colors.dangerFg : 'transparent',
          borderRadius: radius.button,
          borderWidth: 1.5,
          flexDirection: 'row',
          height: 56,
          paddingHorizontal: 16,
        }}
      >
        <TextInput
          accessibilityLabel="Pulse username"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={26}
          onChangeText={setInput}
          placeholder="yourname"
          placeholderTextColor={colors.textFaint}
          style={{ color: colors.text, flex: 1, fontFamily: fonts.semibold, fontSize: 18, padding: 0 }}
          value={input}
        />
        <Text style={{ color: colors.textMuted, fontFamily: fonts.semibold, fontSize: 18 }}>@pulse</Text>
        <View style={{ alignItems: 'flex-end', width: 28 }}>
          {status === 'checking' ? <PulseLoader color={colors.textMuted} size="small" /> : null}
          {status === 'ok' || status === 'same' ? <Check color={colors.accent} size={20} /> : null}
        </View>
      </View>
      <Text
        style={[
          text.caption,
          { color: status === 'ok' ? colors.accent : status === 'bad' ? colors.dangerFg : colors.textMuted },
        ]}
      >
        {message}
      </Text>
    </View>
  )
}
