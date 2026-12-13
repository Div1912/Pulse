function field(error: unknown, key: 'code' | 'message') {
  if (error !== null && typeof error === 'object' && key in error)
    return String((error as Record<string, unknown>)[key])
  if (key === 'message' && error instanceof Error) return error.message
  return typeof error === 'string' && key === 'message' ? error : ''
}

/** The user closed the wallet or declined. A normal outcome — never show it as an error. */
export function isWalletCancel(error: unknown) {
  const code = field(error, 'code')
  const message = field(error, 'message')
  return (
    code === 'ERROR_ASSOCIATION_CANCELLED' ||
    code === 'cancelled' ||
    code === 'authorization-declined' ||
    message.includes('CancellationException') ||
    message.includes('cancelled by user') ||
    message.includes('canceled by user') ||
    message.toLowerCase().includes('declined')
  )
}

/** No wallet app that can handle the request is installed. */
export function isNoWalletFound(error: unknown) {
  const code = field(error, 'code')
  const message = field(error, 'message').toLowerCase()
  return (
    code === 'ERROR_WALLET_NOT_FOUND' ||
    message.includes('wallet not found') ||
    message.includes('no wallet') ||
    message.includes('activitynotfound')
  )
}
