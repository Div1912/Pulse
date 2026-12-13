import { useMemo, useState } from 'react'
import { PanResponder, type GestureResponderEvent } from 'react-native'

/**
 * Touch-and-drag over a chart. `index` is the point under the finger (null when not touching).
 * It grabs the touch at once so the readout shows on press, and lets go if the parent scroll view takes over.
 */
export function useScrub(width: number, count: number, pickAt?: (x: number) => number | null) {
  const [index, setIndex] = useState<number | null>(null)

  const responder = useMemo(() => {
    const at = (e: GestureResponderEvent) => {
      if (width <= 0 || count < 1) return null
      if (pickAt) return pickAt(e.nativeEvent.locationX)
      const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / width))
      return Math.round(ratio * (count - 1))
    }
    return PanResponder.create({
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => setIndex(at(e)),
      onPanResponderMove: (e) => setIndex(at(e)),
      onPanResponderRelease: () => setIndex(null),
      onPanResponderTerminate: () => setIndex(null),
      onPanResponderTerminationRequest: () => true,
      onStartShouldSetPanResponder: () => true,
    })
  }, [count, pickAt, width])

  return { handlers: responder.panHandlers, index }
}
