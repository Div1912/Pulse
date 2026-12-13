export const TP_CHOICES = [25, 50, 100, 200] as const
export const SL_CHOICES = [10, 20, 30, 50] as const

export interface ExitLevels {
  tpPriceUsd: number | null
  slPriceUsd: number | null
}

/** Absolute price targets from the price now: take profit +X %, stop loss −Y %. */
export function targets(price: number, tpPct: number | null, slPct: number | null): ExitLevels {
  return {
    slPriceUsd: slPct === null ? null : price * (1 - slPct / 100),
    tpPriceUsd: tpPct === null ? null : price * (1 + tpPct / 100),
  }
}

/** Which target the price has reached. If somehow both, the stop loss wins: the bad news comes first. */
export function hit(levels: ExitLevels, price: number): 'tp' | 'sl' | null {
  if (levels.slPriceUsd !== null && price <= levels.slPriceUsd) return 'sl'
  if (levels.tpPriceUsd !== null && price >= levels.tpPriceUsd) return 'tp'
  return null
}

const pct = (n: number) => `${Math.round(n)}%`

export function exitAlertText(kind: 'tp' | 'sl', symbol: string, tpPct: number | null, slPct: number | null) {
  return kind === 'tp'
    ? {
        caption: 'Take-profit target reached · tap to sell',
        title: `$${symbol} hit take-profit${tpPct === null ? '' : ` +${pct(tpPct)}`}`,
      }
    : {
        caption: 'Stop-loss level reached · tap to sell',
        title: `$${symbol} hit stop-loss${slPct === null ? '' : ` −${pct(slPct)}`}`,
      }
}
