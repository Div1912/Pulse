import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { searchTokens } from '@/features/feed/data-access/feed-api'

/** Searches tokens by name, symbol or address once the person pauses typing. `active` is false for fewer than 2 characters. */
export function useTokenSearch(input: string) {
  const [debounced, setDebounced] = useState('')
  const q = input.trim()
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 350)
    return () => clearTimeout(t)
  }, [q])
  const active = q.length >= 2
  const query = useQuery({
    enabled: active && debounced === q,
    queryFn: () => searchTokens(q),
    queryKey: ['token-search', q],
    retry: 1,
    staleTime: 30_000,
  })
  return {
    active,
    cards: active ? (query.data?.cards ?? []) : [],
    query,
    waiting: active && (debounced !== q || query.isFetching),
  }
}
