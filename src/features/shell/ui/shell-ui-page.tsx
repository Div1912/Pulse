import { ScrollView, View } from 'react-native'
import Animated from 'react-native-reanimated'
import type { PropsWithChildren } from 'react'
import { cn } from 'heroui-native/utils'

import { useKeyboardAvoidance } from '@/shared/hooks/use-keyboard-height'

type ShellUiPageProps = PropsWithChildren<{
  centered?: boolean
  contentClassName?: string
  contentContainerClassName?: string
}>

export function ShellUiPage({ centered, contentClassName, contentContainerClassName, children }: ShellUiPageProps) {
  const { animatedPaddingStyle } = useKeyboardAvoidance({ inModal: false })

  return (
    <Animated.View style={[{ flex: 1 }, animatedPaddingStyle]}>
      <ScrollView
        className="flex-1 bg-white dark:bg-black"
        contentContainerStyle={{ flexGrow: 1 }}
        contentContainerClassName={cn(
          'gap-6 px-4 py-2',
          {
            'flex-grow justify-center ': centered,
          },
          contentContainerClassName,
        )}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
      >
        <View className={cn('gap-6', contentClassName)}>{children}</View>
      </ScrollView>
    </Animated.View>
  )
}
