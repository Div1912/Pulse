import { useQuery } from '@tanstack/react-query'

import { parseLensSignal } from '@/features/lens/data-access/lens-api'
import { isBackendConfigured } from '@/shared/api/client'
import type { LensParseResponse } from '@/shared/api/types'

async function readFileUriAsBase64(uri: string): Promise<string> {
  const response = await fetch(uri)
  const blob = await response.blob()
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read shared screenshot.'))
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : ''
      const comma = res.indexOf(',')
      resolve(comma >= 0 ? res.slice(comma + 1) : res)
    }
    reader.readAsDataURL(blob)
  })
}

/**
 * Parses an incoming screenshot shared from Android's OS Share Sheet (`pulse://lens?imageUri=file://...`).
 */
export function useIncomingSharedImage(imageUri: string | null, enabled: boolean) {
  return useQuery<LensParseResponse>({
    enabled: enabled && imageUri !== null && isBackendConfigured,
    queryFn: async () => {
      const imageBase64 = await readFileUriAsBase64(imageUri!)
      return parseLensSignal({ imageBase64, mimeType: 'image/jpeg' })
    },
    queryKey: ['lens-shared-image', imageUri],
    retry: false,
  })
}
