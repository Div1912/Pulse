import { ArrowLeft } from 'lucide-react-native'

import { colors } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <AppPressable
      accessibilityLabel="Back"
      onPress={onPress}
      style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
    >
      <ArrowLeft color={colors.text} size={24} strokeWidth={1.75} />
    </AppPressable>
  )
}
