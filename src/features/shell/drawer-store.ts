import { atom } from 'nanostores'

/** The account drawer that slides in from the left (opened from the account pill in the header). */
export const $drawerOpen = atom(false)
/** True while the drawer shows its quick "Manage" view instead of the main menu. */
export const $drawerManage = atom(false)

export const openDrawer = () => $drawerOpen.set(true)
export const closeDrawer = () => {
  $drawerOpen.set(false)
  $drawerManage.set(false)
}
export const setDrawerManage = (on: boolean) => $drawerManage.set(on)
