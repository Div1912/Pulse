import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AppIdentity, WalletAuthorization, WalletAuthorizationCache } from '@wallet-ui/react-native-kit'
import { MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { HeroUINativeProvider } from 'heroui-native/provider'
import { View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import type { PropsWithChildren, ReactNode } from 'react'

import { ClusterProvider, useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { createClusterProps } from '@/features/cluster/data-access/create-cluster-props'
import { kv } from '@/shared/storage'
import { colors } from '@/shared/tokens'
import { ShellUiThemeStatusBar } from '@/features/shell/ui/shell-ui-theme-status-bar'

// MWA wallets (Jupiter, Phantom, Seeker) require an https:// identity URI to keep the session auth_token valid
// across transactions instead of re-prompting "Connect" on every trade.
const identity: AppIdentity = { icon: 'favicon.ico', name: 'Pulse', uri: 'https://github.com/Div1912/Pulse' }

const MWA_CACHE_KEY = 'pulse.mwa.auth'
const mwaCache: WalletAuthorizationCache = {
  async clear() {
    kv.remove(MWA_CACHE_KEY)
  },
  async get() {
    const raw = kv.getString(MWA_CACHE_KEY)
    if (!raw) return undefined
    try {
      return JSON.parse(raw) as WalletAuthorization
    } catch {
      kv.remove(MWA_CACHE_KEY)
      return undefined
    }
  },
  async set(value) {
    if (!value) {
      kv.remove(MWA_CACHE_KEY)
      return
    }
    kv.set(MWA_CACHE_KEY, JSON.stringify(value))
  },
}

const queryClient = new QueryClient()
const clusterConfig = createClusterProps()

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
        <QueryClientProvider client={queryClient}>
          <ClusterProvider store={clusterConfig.store}>
            <AppWalletProviders>{children}</AppWalletProviders>
          </ClusterProvider>
        </QueryClientProvider>
      </HeroUINativeProvider>
    </GestureHandlerRootView>
  )
}

function AppWalletProviders({ children }: PropsWithChildren) {
  const { cluster } = useAppCluster()

  return (
    <MobileWalletProvider cache={mwaCache} cluster={cluster} identity={identity}>
      <View style={{ backgroundColor: colors.bg, flex: 1 }}>
        {children}
        <ShellUiThemeStatusBar />
      </View>
    </MobileWalletProvider>
  )
}
