import * as SecureStore from 'expo-secure-store'
import { createMMKV } from 'react-native-mmkv'

// Non-secret app state (preferences, cached user). The session token goes in SecureStore.
export const kv = createMMKV({ id: 'pulse-app' })

const SESSION_TOKEN_KEY = 'pulse.session-token'

export const secureToken = {
  async clear() {
    try {
      await SecureStore.deleteItemAsync(SESSION_TOKEN_KEY)
    } catch {
      // nothing stored
    }
  },
  async get() {
    try {
      return await SecureStore.getItemAsync(SESSION_TOKEN_KEY)
    } catch {
      return null
    }
  },
  async set(token: string) {
    await SecureStore.setItemAsync(SESSION_TOKEN_KEY, token)
  },
}

export function readJson<T>(key: string): T | undefined {
  const raw = kv.getString(key)
  if (!raw) return undefined
  try {
    return JSON.parse(raw) as T
  } catch {
    return undefined
  }
}

export function writeJson(key: string, value: unknown) {
  kv.set(key, JSON.stringify(value))
}
