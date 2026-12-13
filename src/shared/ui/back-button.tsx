import { ArrowLeft } from 'lucide-react-native'

import { colors } from '@/shared/tokens'
import { GlassButton } from '@/shared/ui/glass-button'

export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <GlassButton
      accessibilityLabel="Back"
      icon={<ArrowLeft color={colors.text} size={22} strokeWidth={1.85} />}
      onPress={onPress}
      variant="icon"
    />
  )
}
