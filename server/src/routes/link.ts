import { randomBytes, randomUUID } from 'node:crypto'
import { Hono } from 'hono'

import type {
  LensInboxItem,
  LensInboxResponse,
  LensInboxStatus,
  PulseLinkPairResponse,
  WatchedWalletPref,
  WatchedWalletsResponse,
} from '../api-types'
import { fail } from '../http'
import { parseSolanaLink } from '../rules/link-parse'
import { pushTokenOf } from '../services/alert-store'
import { addInboxItem, listInbox, updateInboxStatus } from '../services/inbox-store'
import { sendPush } from '../services/push'
import {
  getWatchedPrefs,
  getWatchedWallets,
  setWatchedWalletPref,
  setWatchedWallets,
} from '../services/watched-wallet-store'
import { walletFromRequest } from './auth'

const PAIR_TTL_MS = 10 * 60_000
const RATE_WINDOW_MS = 60_000
const MAX_SENDS_PER_MIN = 10

interface PairSession {
  code: string
  expiresAt: number
  sends: number[]
  token: string
  wallet: string
}

const pairsByCode = new Map<string, PairSession>()

export function resetLinkPairs() {
  pairsByCode.clear()
}

function sweepPairs(now = Date.now()) {
  for (const [code, s] of pairsByCode) {
    if (s.expiresAt <= now) pairsByCode.delete(code)
  }
}

function randomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = randomBytes(6)
  let out = ''
  for (let i = 0; i < 6; i++) out += alphabet[bytes[i]! % alphabet.length]
  return out
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}

/**
 * Pulse Link (Desktop -> Phone) & Lens Inbox routes (C5 + C6):
 * - Phone creates a short-lived (10 min) pairing code + send-only token.
 * - Desktop opens `/l/<code>` in any browser (zero wallet data shown!), pastes a CA / DexScreener link / trade call,
 *   and sends it directly to the phone's Lens Inbox with a live FCM push.
 */
export const pulseLink = new Hono()

pulseLink.post('/link/pair', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to pair your desktop browser.')

  const now = Date.now()
  sweepPairs(now)
  for (const [existingCode, s] of pairsByCode) {
    if (s.wallet === wallet) pairsByCode.delete(existingCode)
  }

  const code = randomCode()
  const token = randomBytes(18).toString('base64url')
  const expiresAt = now + PAIR_TTL_MS
  pairsByCode.set(code, { code, expiresAt, sends: [], token, wallet })

  const origin = new URL(c.req.url).origin
  return c.json({
    code,
    expiresAt,
    token,
    url: `${origin}/l/${code}?t=${encodeURIComponent(token)}`,
  } satisfies PulseLinkPairResponse)
})

pulseLink.delete('/link/pair', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  for (const [code, s] of pairsByCode) {
    if (s.wallet === wallet) pairsByCode.delete(code)
  }
  return c.json({ ok: true })
})

/** Minimal, zero-wallet-data desktop handoff page served directly from the Pulse server. */
pulseLink.get('/l/:code', (c) => {
  const code = c.req.param('code').trim().toUpperCase()
  const token = (c.req.query('t') ?? '').trim()
  sweepPairs()
  const session = pairsByCode.get(code)
  const valid = Boolean(session && session.token === token && session.expiresAt > Date.now())

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Pulse Link — Send to Phone</title>
<style>
  body { margin:0; background:#0b0d0e; color:#f4f3ef; font-family:Inter,system-ui,-apple-system,sans-serif; display:flex; min-height:100vh; align-items:center; justify-content:center; padding:20px; }
  .card { width:100%; max-width:460px; background:#15171a; border:1px solid rgba(255,255,255,0.09); border-radius:20px; padding:24px; box-sizing:border-box; }
  h1 { margin:0 0 6px; font-size:20px; }
  p { margin:0 0 16px; color:#9e9d99; font-size:14px; line-height:1.45; }
  textarea { width:100%; min-height:110px; box-sizing:border-box; background:#1e2126; color:#f4f3ef; border:1px solid rgba(255,255,255,0.12); border-radius:12px; padding:12px; font-size:14px; resize:vertical; }
  button { width:100%; margin-top:12px; height:46px; border:none; border-radius:999px; background:#61ee81; color:#0b0d0e; font-weight:700; font-size:15px; cursor:pointer; }
  button:disabled { opacity:0.5; cursor:not-allowed; }
  .status { margin-top:12px; font-size:13px; min-height:18px; }
  .ok { color:#61ee81; }
  .err { color:#f86274; }
</style>
</head>
<body>
  <div class="card">
    <h1>Pulse Link · Desktop → Phone</h1>
    ${
      valid
        ? `<p>Paste any Solana mint, DexScreener / Birdeye / pump.fun / jup.ag link, or trade setup. It arrives directly in your phone's Lens Inbox. No wallet data is exposed here.</p>
    <textarea id="txt" placeholder="Paste CA, DexScreener link, or SOL LONG Entry 180 TP 200 SL 170..."></textarea>
    <button id="btn">Send to Phone</button>
    <div id="st" class="status"></div>
    <script>
      const btn = document.getElementById('btn');
      const txt = document.getElementById('txt');
      const st = document.getElementById('st');
      btn.onclick = async () => {
        const text = txt.value.trim();
        if (!text) return;
        btn.disabled = true; st.className = 'status'; st.textContent = 'Sending...';
        try {
          const r = await fetch('/link/send', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code: ${JSON.stringify(code)}, token: ${JSON.stringify(token)}, text })
          });
          const j = await r.json();
          if (!r.ok) { st.className = 'status err'; st.textContent = j.error?.message || 'Failed to send.'; }
          else { st.className = 'status ok'; st.textContent = 'Sent to your phone!'; txt.value = ''; }
        } catch { st.className = 'status err'; st.textContent = 'Network error.'; }
        btn.disabled = false;
      };
    </script>`
        : `<p class="err">This Pulse Link (${escapeHtml(code)}) has expired or been revoked. Generate a fresh link from Pulse on your phone.</p>`
    }
  </div>
</body>
</html>`
  return c.html(html, valid ? 200 : 410)
})

pulseLink.post('/link/send', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { code?: unknown; text?: unknown; token?: unknown } | null
  const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : ''
  const token = typeof body?.token === 'string' ? body.token.trim() : ''
  const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 2000) : ''

  if (!code || !token) return fail(c, 401, 'unauthorized', 'Missing pairing code or token.')
  if (!text) return fail(c, 400, 'bad_request', 'Paste a link, mint address, or trade call.')

  const now = Date.now()
  sweepPairs(now)
  const session = pairsByCode.get(code)
  if (!session || session.token !== token) {
    return fail(c, 401, 'expired_link', 'This Pulse Link is invalid, expired, or revoked.')
  }

  session.sends = session.sends.filter((t) => now - t < RATE_WINDOW_MS)
  if (session.sends.length >= MAX_SENDS_PER_MIN) {
    return fail(c, 429, 'rate_limited', 'Too many sends in a minute. Wait a moment and try again.')
  }
  session.sends.push(now)

  const parsed = parseSolanaLink(text)
  const item: LensInboxItem = {
    createdAt: now,
    id: randomUUID(),
    mint: parsed.kind === 'mint' ? parsed.mint : null,
    rawText: text,
    source: 'desktop_link',
    status: 'new',
    symbol: parsed.kind === 'symbol' ? parsed.symbol : null,
  }
  addInboxItem(session.wallet, item)

  const pushTo = pushTokenOf(session.wallet)
  if (pushTo) {
    void sendPush({
      body: text.length > 90 ? `${text.slice(0, 87)}...` : text,
      data: { inboxId: item.id, route: '/lens/inbox', type: 'lens_inbox' },
      title: 'Received from desktop',
      to: pushTo,
    }).catch(() => undefined)
  }

  return c.json({ item, ok: true }, 201)
})

pulseLink.get('/inbox', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to view your Lens Inbox.')
  return c.json({ items: listInbox(wallet) } satisfies LensInboxResponse)
})

pulseLink.patch('/inbox/:id', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  const body = (await c.req.json().catch(() => null)) as { status?: unknown } | null
  const allowed: readonly LensInboxStatus[] = ['new', 'watching', 'traded', 'skipped', 'expired']
  const status =
    typeof body?.status === 'string' && (allowed as readonly string[]).includes(body.status)
      ? (body.status as LensInboxStatus)
      : null
  if (!status) return fail(c, 400, 'bad_status', 'Provide a valid inbox status.')
  const updated = updateInboxStatus(wallet, c.req.param('id'), status)
  if (!updated) return fail(c, 404, 'not_found', 'Inbox item not found.')
  return c.json({ item: updated })
})

/** Synced watch-only wallets (C1, max 50, union-merge supported) + per-wallet alerts (M3). */
pulseLink.get('/watched', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to sync watched wallets.')
  return c.json({ prefs: getWatchedPrefs(wallet), wallets: getWatchedWallets(wallet) } satisfies WatchedWalletsResponse)
})

pulseLink.put('/watched', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to sync watched wallets.')
  const body = (await c.req.json().catch(() => null)) as { merge?: unknown; wallets?: unknown } | null
  if (!body || !Array.isArray(body.wallets)) return fail(c, 400, 'bad_request', 'Provide a list of wallet addresses.')
  const saved = setWatchedWallets(wallet, body.wallets as string[], Boolean(body.merge))
  return c.json({ prefs: getWatchedPrefs(wallet), wallets: saved } satisfies WatchedWalletsResponse)
})

pulseLink.put('/watched/:address/alerts', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to configure watched-wallet alerts.')
  const address = c.req.param('address').trim()
  const body = (await c.req.json().catch(() => null)) as Partial<
    Pick<WatchedWalletPref, 'alertsEnabled' | 'minUsd' | 'sides'>
  > | null
  if (!body || typeof body !== 'object') return fail(c, 400, 'bad_request', 'Provide alert preferences.')
  const pref = setWatchedWalletPref(wallet, address, body)
  if (!pref) return fail(c, 400, 'bad_address', 'Invalid Solana wallet address.')
  return c.json({ pref, prefs: getWatchedPrefs(wallet), wallets: getWatchedWallets(wallet) })
})
