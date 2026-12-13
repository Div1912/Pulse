# Pulse — UI Constitution (mandatory for every screen)

Part A is the user's original instruction, kept word for word. Part B says how each rule
applies to Pulse, which is an **Expo React Native** app (not Jetpack Compose). Part C settles
the places where the rules and the reference images disagree. Tokens live in
`DESIGN_SYSTEM.md`; layouts live in `SCREENS.md`; reference images live in `design/refs/`.

---

## Part A — Original instruction (verbatim)

# ANDROID WEB3 APP — HIGH-CRAFT & EDITORIAL UI CONSTITUTION

You are a Staff Android Jetpack Compose Engineer & Design Technologist. Your sole mission is to craft an ultra-smooth, tactile, editorial-grade Web3 Android app inspired by the warm minimalism, spatial clarity, and fluid motion of Anthropic's Claude mobile app—NEVER generic crypto templates.

## 1. STRICT BAN ON GENERIC TEMPLATES & DEFAULT FONTS
- **Zero Generic AI/Crypto Clutter:** Strictly FORBIDDEN from using default Material 3 purple palettes, neon cyberpunk gradients, heavy drop shadows, thick card borders, or unrequested placeholder widgets.
- **No Default System Fonts:** NEVER use `FontFamily.Default` or generic `Roboto`. Configure custom Google Fonts (`Plus Jakarta Sans` or `Inter` for crisp UI/numbers, paired with `Newsreader` or `Instrument Serif` for high-craft editorial headers and balances).
- **Tabular Numbers Always:** Apply `fontFeatureSettings = "tnum"` on every balance, token price, percentage, and gas fee so live updates never cause horizontal text jitter.
- **Reference-Locked Execution:** Inspect `/design_refs` or the provided Figma node first. Replicate exact spacing, corner radii, and hierarchy. Do NOT invent extra buttons, banners, or cards not present in the reference.

## 2. CLAUDE-INSPIRED AESTHETIC & COLOR SYSTEM
- **Warm, Tactile Surfaces (No Harsh Pitch Black):** Use rich, low-eye-strain charcoal/ink tones (`#131314` background, `#1C1C1E` elevated cards, `#262629` interactive pills) with subtle warm off-white text (`#F4F3EF`) and muted secondary labels (`#9E9D99`).
- **Restrained Accent Colors:** Use a single refined accent (e.g., warm terracotta `#D97757` or muted sage/amber) strictly for primary actions and active states—never rainbow badges.
- **Whisper-Quiet Borders:** Use `1.dp` hairline dividers (`Color.White.copy(alpha = 0.06f)`) and generous whitespace (`20.dp` screen margins, `16.dp`–`24.dp` section breathing room) instead of boxed-in grids.

## 3. BUTTERY 120Hz MOTION & SCROLLING PHYSICS
- **Claude-Like Tactile Physics:** Replace linear or abrupt transitions with organic springs: `spring(dampingRatio = 0.85f, stiffness = 380f)` for sheets, drawers, and expandable wallet cards.
- **Subtle Press Feedback:** Every clickable token row or action pill must have a gentle scale-down press state (`0.98f`) and subtle haptic feedback (`HapticFeedbackType.TextHandleMove`).
- **Zero Recomposition Lag:** Annotate all UI state models with `@Immutable` or `@Stable`. Never pass unstable `List` or `Map` instances directly into Composables.
- **Mandatory LazyList Optimization:** Every `LazyColumn` / `LazyRow` `items()` block MUST define `key = { it.id }` and `contentType`. Use `remember { derivedStateOf { ... } }` for scroll-driven header fades and sticky bars.
- **Edge-to-Edge Fluidity:** Always enable `enableEdgeToEdge()` in `MainActivity` and handle `WindowInsets` cleanly so lists glide seamlessly behind transparent status and navigation bars.

## 4. WEB3 UX CLARITY & LIBRARIES
- **Human-Readable Signing:** Transaction previews must look like a clean, calm receipt—highlighting exact asset outflow/inflow and network fee without intimidating hex dumps (keep raw hashes tucked inside an expandable "Details" accordion).
- **Preferred Stack:** Use `Coil 3` (with memory/disk caching and crossfade) for token icons, `Haze` for soft frosted glass bottom bars, and `Reown AppKit` / `Solana Mobile Stack` for wallet connections.

## 5. PRE-CODE CHECKLIST (MANDATORY)
Before generating any screen code:
1. Confirm which reference image or screen flow you are matching.
2. List the exact typography scale, color tokens, and spacing values you will apply.
3. Strip away any UI element not explicitly requested or shown in the reference.

---

## Part B — How each rule maps to Pulse (Expo React Native)

| Rule (Compose) | Pulse equivalent (Expo RN) |
|---|---|
| `/design_refs` | `docs/design/refs/` — open the matching image before any screen work |
| Custom Google Fonts | `@expo-google-fonts/inter` (UI + numbers) and `@expo-google-fonts/instrument-serif` (editorial: hero balance, onboarding headlines). Loaded via `expo-font` config plugin so they are embedded, no runtime flash. Never rely on the system font. |
| `fontFeatureSettings = "tnum"` | `fontVariant: ['tabular-nums']` on every price, %, balance, fee, countdown. Use the shared `<Num>` text component, which sets it — never a bare `<Text>` for numbers. |
| `spring(dampingRatio 0.85, stiffness 380)` | Reanimated: `withSpring(v, { stiffness: 380, damping: 33, mass: 1 })` (damping = 2·0.85·√380 ≈ 33). Exported once as `SPRING` in `src/shared/motion.ts`. Used for sheets, expanding cards, tab underline, chip selection. |
| Press scale 0.98 + `TextHandleMove` haptic | Shared `<Pressable>` wrapper: Reanimated scale to 0.98 on press-in (spring back), `Haptics.selectionAsync()` (expo-haptics — the light "tick" equivalent). Every row, chip and pill uses it. |
| `@Immutable` / `@Stable`, no unstable lists | React Compiler is already on (`app.json → experiments.reactCompiler`). Rows are `React.memo` components taking **primitive props** (id, symbol, priceText…), never whole arrays/objects built during render. Selectors in TanStack Query (`select`) return stable shapes. |
| LazyColumn `key` + `contentType` | `@shopify/flash-list`: `keyExtractor={item => item.id}` and `getItemType` on every list (feed rows, wallets, positions, alerts). No `ScrollView` + `map` for lists longer than 10. |
| `derivedStateOf` scroll header | `useAnimatedScrollHandler` + `useDerivedValue` on the UI thread for header fade/compact title. Never `setState` on scroll. |
| `enableEdgeToEdge()` + `WindowInsets` | Expo 58 is edge-to-edge on Android by default. Use `react-native-safe-area-context` insets; lists scroll under the transparent status bar and bottom bar, with content padding = inset + bar height. |
| Coil 3 | `expo-image` with `cachePolicy="memory-disk"`, `transition={150}` crossfade, placeholder = letter avatar on `surface-3`. |
| Haze frosted bottom bar | `expo-blur` `BlurView` (`intensity` ~40, `tint="dark"`, Android `experimentalBlurMethod="dimezisBlurView"`) behind the tab bar with a `#131314` at 70% overlay; fallback to solid `surface` at 95% if blur is slow on the device. |
| Reown AppKit / Solana Mobile Stack | **Solana Mobile Stack only:** MWA via `@wallet-ui/react-native-kit` + Seeker Connect (ARCHITECTURE §7.1). Reown AppKit is not used (D-19). |
| Human-readable signing | Every trade first shows a **receipt** (see SCREENS "Review receipt"): You pay / You receive / Network fee / Jupiter fee / Pulse fee $0.00. Signature, route and raw tx stay inside a collapsed **Details** row. |

## Part C — Conflicts settled (logged as decisions in PROGRESS.md)

1. **Accent colour (D-20).** The constitution suggests terracotta; the Pulse reference image
   uses one green (`#61EE81`) for every primary action and active state. The reference wins
   (reference-locked rule). It stays the **single** accent. Because green also means "up/Safe",
   up/Safe text uses a softer green (`#87DB7F`) so the button colour stays distinct.
2. **Surfaces.** Constitution values are used (`#131314` / `#1C1C1E` / `#262629`); they are
   within a shade of the reference (`#111315` / `#1A1C1F` / `#222629`).
3. **Fonts (D-21).** The reference uses a clean sans for titles ("Pulse", "KITE"), so Inter is
   used for all UI, titles and numbers. Instrument Serif is used only where it adds the
   editorial feel without fighting the reference: the Portfolio hero balance, onboarding
   headlines, and the share card headline.
4. **Navigation (D-22).** The reference bottom bar is **Discover · Smart Money · Portfolio ·
   Alerts**, and the header has a **Wallet ●** pill. This replaces the earlier tab plan.
   Predict is not in the reference bar — see Q-06.
5. **Buy on the token screen (D-23).** The reference puts amount chips, TP/SL rows, Pulse fee
   and **Review buy · $20** directly on the token screen, so there is no separate buy sheet;
   "Review buy" opens the receipt sheet, then the wallet.
6. **Second reference (wallet home).** Used only for the **Portfolio** screen: large balance,
   "+$x (y%) Today" line, then a clean token list (icon, name, price · change, value, amount).
   Its Buy/Swap/Send/Receive buttons, banner, "Money/APY" and the floating + button are **not**
   copied — they are not Pulse features.

## Pre-code checklist template (paste in the PR/commit message for each screen)

```
Screen: <ID from PRODUCT.md>      Reference: refs/<file> (panel n) | none → follows SCREENS.md
Type:   <styles used, e.g. title-lg Inter 32/700, body 15/400, num tnum>
Colour: <tokens used>
Space:  margin 20, section gap 16–24, row height 72, radius 14/999
Removed: <anything not in the reference that was left out>
```
6. **New layout reference (D-24, 13 Dec 2026).** The owner replaced the layout reference with a
   wallet app's Home, Markets, Trade and Portfolio screens plus its side drawer and a four-page
   animated welcome. Pulse follows that *structure*: floating rounded bottom bar with a pill on
   the current tab (Home · Markets · Trade · Portfolio · Alerts; Smart Money is reached from
   Home and Markets), an account pill header with Predict / Look up / Alerts icons, a left
   drawer, big rounded group cards with bold headings, and a keypad Trade screen. It does **not**
   copy that app's artwork, logos, token icons, copy or promos, and it keeps Pulse's own palette
   (`#131314`, one green accent) and Instrument Serif headlines. Features Pulse does not have
   (perps, stocks, card, send, seed phrase) are left out instead of faked.

