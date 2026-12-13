import { atom } from 'nanostores'

/** The account drawer that slides in from the left (opened from the account pill in the header). */
export const $drawerOpen = atom(false)

export const openDrawer = () => $drawerOpen.set(true)
export const closeDrawer = () => $drawerOpen.set(false)
