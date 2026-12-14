import { atom } from 'nanostores'
import { Easing, makeMutable, withSpring, withTiming } from 'react-native-reanimated'

/** UI-thread progress for the Home floating dock: 0 = hidden under BottomNav, 1 = popped out above sunken BottomNav. */
export const homeDockProgress = makeMutable(0)

/** UI-thread scroll Y tracker for Home so focus restoration reads current offset without React hook immutability issues. */
export const homeDockScrollY = makeMutable(0)

/** UI-thread hysteresis latch so the scroll worklet only fires a spring when crossing thresholds. */
export const homeDockTarget = makeMutable(0)

/** Lightweight boolean mirror used only by FloatingActions for `pointerEvents` and pausing hidden snowfall. */
export const $homeDockOpen = atom(false)

/** Lightweight boolean mirror for Home header compact balance pill `pointerEvents` (avoids HomeFeature re-render). */
export const $homeHeaderSunk = atom(false)

/** Snappy, cushioned spring tuned for simultaneous bar sink + pill pop-out without harsh bounce. */
export const DOCK_SPRING = {
  damping: 20,
  mass: 0.88,
  stiffness: 225,
} as const

export const DOCK_POP_IN_Y = 36
export const DOCK_TUCK_OUT_Y = 14

export function setHomeDockOpen(open: boolean) {
  if ($homeDockOpen.get() !== open) {
    $homeDockOpen.set(open)
  }
}

export function setHomeHeaderSunk(sunk: boolean) {
  if ($homeHeaderSunk.get() !== sunk) {
    $homeHeaderSunk.set(sunk)
  }
}

export function animateHomeDock(open: boolean, reducedMotion: boolean) {
  const next = open ? 1 : 0
  if (homeDockTarget.value === next && $homeDockOpen.get() === open) return
  homeDockTarget.set(next)
  homeDockProgress.set(
    reducedMotion
      ? withTiming(next, { duration: 120, easing: Easing.out(Easing.quad) })
      : withSpring(next, DOCK_SPRING),
  )
  setHomeDockOpen(open)
}
