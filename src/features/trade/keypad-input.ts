/** Typing a dollar amount on the Trade keypad. Pure, so the rules are easy to check. */
export const MAX_DIGITS = 7

/** Add one key ("0"-"9", ".", or "back") to what has been typed. At most `maxDecimals` decimals; no leading zeros. */
export function pressKey(current: string, key: string, maxDecimals = 2): string {
  if (key === 'back') return current.slice(0, -1)
  if (key === '.') {
    if (current.includes('.') || maxDecimals === 0) return current
    return current === '' ? '0.' : `${current}.`
  }
  if (!/^[0-9]$/.test(key)) return current
  const [whole = '', fraction] = current.split('.')
  if (fraction !== undefined) return fraction.length >= maxDecimals ? current : `${current}${key}`
  if (current === '0') return key === '0' ? current : key
  if (whole.length >= MAX_DIGITS) return current
  return `${current}${key}`
}

/** The typed text as a number, or 0 when there is nothing valid yet. */
export const amountOf = (typed: string): number => {
  const n = Number(typed)
  return Number.isFinite(n) ? n : 0
}

/** A share of a balance as typed text, rounded down to cents so it never goes over the balance. */
export function shareOf(balance: number, percent: number): string {
  if (!(balance > 0)) return ''
  const cents = Math.floor(((balance * percent) / 100) * 100 + 1e-9)
  if (cents <= 0) return ''
  const value = cents / 100
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}
