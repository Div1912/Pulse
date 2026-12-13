/**
 * Plan §08 stack: "Postgres for push tokens, follows and alert state". With Supabase on, these two stores live in their
 * own tables instead of a `kv` row: `follows`, `push_tokens`, `alerts` and `alert_state`. Every table has a text `id`
 * primary key so rows can be upserted and deleted by key. The other stores (users, exits, trades, predictions) stay in
 * `kv`.
 */
export type Row = Record<string, unknown> & { id: string }

export interface TableCodec {
  tables: string[]
  encode(data: unknown): Record<string, Row[]>
  decode(rows: Record<string, Row[]>): unknown
  /** True when the tables hold nothing (a fresh database), so the old `kv` row is used once and then moved. */
  empty(rows: Record<string, Row[]>): boolean
}

const isEmpty = (rows: Record<string, Row[]>) => Object.values(rows).every((r) => r.length === 0)

const followsCodec: TableCodec = {
  decode(rows) {
    const out: Record<string, string[]> = {}
    const sorted = [...(rows.follows ?? [])].sort((a, b) => Number(a.position) - Number(b.position))
    for (const r of sorted) (out[String(r.user_wallet)] ??= []).push(String(r.followed_wallet))
    return out
  },
  empty: isEmpty,
  encode(data) {
    const rows: Row[] = []
    for (const [user, wallets] of Object.entries((data ?? {}) as Record<string, string[]>)) {
      wallets.forEach((wallet, position) =>
        rows.push({ followed_wallet: wallet, id: `${user}:${wallet}`, position, user_wallet: user }),
      )
    }
    return { follows: rows }
  },
  tables: ['follows'],
}

interface AlertsDb {
  enabled: Record<
    string,
    { pushToken: string | null; drop?: boolean; pull?: boolean; followed?: boolean; summary?: boolean }
  >
  alerts: {
    id: string
    user: string
    type: string
    mint: string
    symbol: string
    title: string
    caption: string
    at: number
    readAt: number | null
    label?: string | null
  }[]
  seen?: Record<string, string[]>
  summaryDay?: Record<string, string>
}

const optBool = (v: unknown) => (typeof v === 'boolean' ? v : undefined)

const alertsCodec: TableCodec = {
  decode(rows) {
    const db: AlertsDb = { alerts: [], enabled: {}, seen: {}, summaryDay: {} }
    for (const r of rows.push_tokens ?? []) {
      const prefs: AlertsDb['enabled'][string] = { pushToken: (r.push_token as string | null) ?? null }
      for (const k of ['drop', 'pull', 'followed', 'summary'] as const) {
        const v = optBool(r[k])
        if (v !== undefined) prefs[k] = v
      }
      db.enabled[String(r.user_wallet)] = prefs
    }
    db.alerts = (rows.alerts ?? [])
      .map((r) => ({
        at: Number(r.at),
        caption: String(r.caption),
        id: r.id,
        label: (r.label as string | null) ?? null,
        mint: String(r.mint),
        readAt: r.read_at === null || r.read_at === undefined ? null : Number(r.read_at),
        symbol: String(r.symbol),
        title: String(r.title),
        type: String(r.type),
        user: String(r.user_wallet),
      }))
      .sort((a, b) => a.at - b.at)
    for (const r of rows.alert_state ?? []) {
      const user = String(r.user_wallet)
      if (Array.isArray(r.seen)) db.seen![user] = r.seen as string[]
      if (typeof r.summary_day === 'string') db.summaryDay![user] = r.summary_day
    }
    return db
  },
  empty: isEmpty,
  encode(data) {
    const db = (data ?? { alerts: [], enabled: {} }) as AlertsDb
    const push_tokens: Row[] = Object.entries(db.enabled ?? {}).map(([user, p]) => ({
      drop: p.drop ?? null,
      followed: p.followed ?? null,
      id: user,
      pull: p.pull ?? null,
      push_token: p.pushToken,
      summary: p.summary ?? null,
      user_wallet: user,
    }))
    const alerts: Row[] = (db.alerts ?? []).map((a) => ({
      at: a.at,
      caption: a.caption,
      id: a.id,
      label: a.label ?? null,
      mint: a.mint,
      read_at: a.readAt,
      symbol: a.symbol,
      title: a.title,
      type: a.type,
      user_wallet: a.user,
    }))
    const users = new Set([...Object.keys(db.seen ?? {}), ...Object.keys(db.summaryDay ?? {})])
    const alert_state: Row[] = [...users].map((user) => ({
      id: user,
      seen: db.seen?.[user] ?? [],
      summary_day: db.summaryDay?.[user] ?? null,
      user_wallet: user,
    }))
    return { alert_state, alerts, push_tokens }
  },
  tables: ['push_tokens', 'alerts', 'alert_state'],
}

/** Store name (file name without .json) → its tables. */
export const TABLE_STORES: Record<string, TableCodec> = { alerts: alertsCodec, follows: followsCodec }

/** Rows to upsert and ids to delete so `before` becomes `after` (rows compared by their JSON). */
export function diffRows(before: Map<string, string>, after: Row[]): { upsert: Row[]; remove: string[] } {
  const next = new Map(after.map((r) => [r.id, JSON.stringify(r)]))
  const upsert = after.filter((r) => before.get(r.id) !== next.get(r.id))
  const remove = [...before.keys()].filter((id) => !next.has(id))
  return { remove, upsert }
}
