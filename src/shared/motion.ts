// One spring for the whole app (UI Constitution §3): damping ratio 0.85, stiffness 380
// → damping = 2 · 0.85 · √380 ≈ 33.
export const SPRING = { damping: 33, mass: 1, stiffness: 380 } as const

export const PRESS_SCALE = 0.98
