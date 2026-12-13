interface PoolLike<A> {
  attributes: A & { reserve_in_usd: string | null }
  relationships: { base_token: { data: { id: string } } }
}

/**
 * The pool to price a token against: the most liquid one where the token is the BASE token. A pool's token price,
 * price change and chart are all the base token's, so a pool that has the token on the quote side would show the
 * other token's numbers (SOL on a SOL-quoted pool showed another coin's price).
 */
export function pickMainPool<A, P extends PoolLike<A>>(pools: P[], mint: string): P | null {
  const liquidity = (p: P) => Number(p.attributes.reserve_in_usd) || 0
  return (
    pools
      .filter((p) => p.relationships.base_token.data.id.endsWith(`_${mint}`))
      .sort((a, b) => liquidity(b) - liquidity(a))[0] ?? null
  )
}
