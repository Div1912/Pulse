import { DROP_WINDOW_MS, type PriceSample } from '../rules/alerts'

/** Per-token price samples taken by the alert engine, so "−15 % within 30 min" can be computed (D-07). */
const samples = new Map<string, PriceSample[]>()

export function recordPrice(mint: string, price: number, at = Date.now()) {
  const list = samples.get(mint) ?? []
  const last = list[list.length - 1]
  if (!last || at - last.at >= 30_000) list.push({ at, price })
  while (list.length && at - list[0]!.at > DROP_WINDOW_MS) list.shift()
  samples.set(mint, list)
}

export const priceSamples = (mint: string) => samples.get(mint) ?? []
