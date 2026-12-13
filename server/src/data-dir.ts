import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_DIR = fileURLToPath(new URL('../data', import.meta.url))

/**
 * Where a JSON store lives. `override` is a store's own env var (used by tests); otherwise `DATA_DIR` (on Railway:
 * the mounted volume, e.g. /data) or `server/data` locally. Until Postgres is set up this is the only database.
 */
export const dataFile = (name: string, override?: string) => override ?? join(process.env.DATA_DIR ?? DEFAULT_DIR, name)
