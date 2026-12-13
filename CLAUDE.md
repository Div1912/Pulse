# Pulse — rules for any agent working in this repo

Pulse is an Android trading app for Solana traders on the Seeker phone, built for the
CoinGecko × Superteam India "Long Tail" hackathon (Seeker mobile track).
**Submission target: Tue 15 Dec 2026, 23:30 IST** (hard deadline 16 Dec 05:29 IST).

The plan is locked: `Pulse_Final_Plan_Rev_4.1.pdf` (13 Dec 2026). Everything in `docs/` is
that plan turned into build instructions. **Do not re-analyse the repo or the PDF.** Read the
docs, do the next task, update the docs.

---

## 1. Read order at the start of every session

1. `docs/PROGRESS.md` — current phase, the next task, open questions, decisions.
2. The matching step in `docs/IMPLEMENTATION.md` — files to create, done-when.
3. Only the parts of these you are touching:
   - `docs/PRODUCT.md` — what each screen does, every business rule and number.
   - `docs/ARCHITECTURE.md` — backend, API contract, data model, external APIs.
   - **UI work:** `docs/design/UI_CONSTITUTION.md` (mandatory rules) → open the reference
     image in `docs/design/refs/` → `docs/design/DESIGN_SYSTEM.md` (tokens) →
     `docs/design/SCREENS.md` (layout).
   - `docs/TESTING.md` — what must pass before a step counts as done.

If the code and the docs disagree, the docs win. If the docs are wrong, fix the docs first,
log the change in `PROGRESS.md → Decisions`, then change the code.

Source-of-truth order: Rev 4.1 PDF > PRODUCT.md > ARCHITECTURE.md > IMPLEMENTATION.md > code.

## 2. After every task

1. Tick the task in `docs/PROGRESS.md`, write one line in the log (what changed, what's next).
2. If you made a choice the docs didn't cover, add it to **Decisions** with an ID (D-xx).
3. If you are blocked, add it to **Open questions** (Q-xx) and move to the next unblocked task.
4. Commit: `feat(<area>): <what>` / `fix(...)` / `docs(...)`. Small commits, one step each.

## 3. Repo layout

```
/                      Expo app (from the official Solana Mobile template — keep the first commit)
  src/app/             expo-router routes only (thin files that render a feature)
  src/features/<name>/ feature code: data-access/ (hooks, API calls), ui/ (components), util/
  src/shared/          api client, ws client, formatting, constants, theme tokens
  server/              backend (Hono + Postgres). Own package.json. Never imported by the app.
  docs/                plan and progress (this folder)
```

Feature folders: `onboarding, auth, feed, token, trade, exits, wallets, alerts, portfolio,
predict, settings, widget, share`. Existing template folders (`cluster, core, shell, wallet,
tools`) stay until replaced; `tools` is removed before release.

## 4. Hard rules — money, safety, honesty (never break these)

1. **No secrets in the app.** CoinGecko, Jupiter and RPC keys live only in `server/.env`.
   The app knows only `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WS_URL`.
2. **The backend never holds user keys and cannot move funds.** Every money movement is a
   transaction the user signs in their wallet (MWA / Seeker Connect).
3. **No invented numbers.** No fallback prices, no estimated balances. Missing data shows
   as `—` with a reason. Data older than 5 min turns the safety label to `Unknown`.
4. **Summarise before signing.** Every transaction shows what it does and its full cost
   (price impact, network fee, Jupiter fee, `Pulse fee $0.00`) before the wallet opens.
5. **Price check before every buy/sell:** Jupiter quote vs CoinGecko price must be within
   3%, or stop and explain.
6. **Danger tokens** can be bought only after a second confirm that repeats the reason.
7. **Prediction points are never cashable, tradable or convertible.** No purchases.
8. **"Data by CoinGecko"** on every screen that shows CoinGecko data, with data age.
9. **Mainnet test money:** swaps ≤ $5 while testing; Jupiter Trigger orders need ≥ $10.
10. **Never stage a demo.** Alerts and trades in the video are real.
11. "Not financial advice" stays visible in onboarding, token screen footer and settings.

## 5. Code conventions

- TypeScript strict, no `any`. Kit stack only (`@solana/kit`, `@wallet-ui/react-native-kit`).
  **Never add `@solana/web3.js`.**
- Server state through TanStack Query. Query keys start with the feature and include
  `chain` where chain data is involved: `['feed', tab]`, `['token', mint]`.
- Amounts: base units as `bigint` or decimal `string` end to end. Never `parseFloat` a token
  amount. Formatting lives in `src/shared/format.ts` only.
- Styling: Uniwind (Tailwind classes) + our own `src/shared/ui` components (HeroUI Native only
  where it can be fully restyled). Colours, fonts, spacing and motion come only from
  `docs/design/DESIGN_SYSTEM.md` — no ad-hoc hex values, no system font, no default
  Material/HeroUI look.
- **UI Constitution (docs/design/UI_CONSTITUTION.md) is mandatory:** before any screen,
  write the pre-code checklist (reference, type scale, tokens, spacing, what was removed).
  Reference-locked screens match `docs/design/refs/` exactly; never add buttons, banners or
  cards that aren't in the reference or SCREENS.md. Numbers always tabular (`<Num>`), presses
  scale 0.98 + haptic, springs from `src/shared/motion.ts`, lists on FlashList with keys and
  item types, edge-to-edge with safe-area insets.
- Routes are thin: `src/app/token/[mint].tsx` just renders `TokenFeatureScreen`.
- File names: `<feature>-feature-<thing>.tsx`, `<feature>-ui-<thing>.tsx`,
  `use-<thing>.ts` (matches the template).
- Server: Hono, zod validation on every input, Drizzle ORM, pino logs. Pure business rules
  (safety label, late meter, prediction settle, cost breakdown) live in `server/src/rules/`
  as pure functions with unit tests.
- Errors shown to users say what to do next ("Wallet closed — tap Buy to try again").
  Wallet cancel is not an error: return to the previous state silently.

## 6. Commands

App (repo root): `npm run dev` (dev client), `npm run android` (build + install),
`npx tsc --noEmit`, `npm run lint:check`.
Server (`server/`): `npm run dev`, `npm test`, `npm run db:push`, `npm run build`.
Use a development build — **Expo Go will not work** (MWA is native).

## 7. Don't

- Don't add anything listed under "Not in version 1" in `PRODUCT.md §9`.
- Don't call CoinGecko or Jupiter from the app — always through the backend.
- Don't build reconnect loops around the wallet; each wallet call is its own session.
- Don't cut anything on the "never cut" list in `IMPLEMENTATION.md §4`.
