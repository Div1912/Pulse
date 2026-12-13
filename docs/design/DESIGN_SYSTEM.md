# Pulse — Design system

Follows `UI_CONSTITUTION.md` (read it first) and the reference images in `design/refs/`.
Warm charcoal surfaces, one green accent, hairline dividers, Inter with tabular numbers,
spring motion. Implement these values once in `src/shared/tokens.ts`, `src/shared/motion.ts`
and the Uniwind theme; screens use tokens only, never raw hex.

## References
| File | Used for |
|---|---|
| `refs/pulse-triptych-discover-token-smartmoney.png` | Panel 1 Discover feed · Panel 2 Token + buy · Panel 3 Smart money. **Locked**: match spacing, radii, hierarchy. |
| `refs/wallet-home-portfolio-style.png` | Portfolio hero balance + token list style only (see UI_CONSTITUTION Part C.6) |

## Principles
1. One main action per screen, full-width at the bottom of the content.
2. Currency first: `₹2,340` large, `$26.40` small under it.
3. Colour carries meaning only: accent = action/active, green = up/Safe, red = down/Danger,
   amber = Risky. Nothing decorative.
4. Show the source: "Data by CoinGecko" with the CoinGecko mark at the bottom of every data screen.
5. A calm receipt before every signature; raw details collapsed.
6. Nothing that is not in the reference or the spec. No banners, promos, extra cards.

## Colour tokens (sampled from the reference, aligned to the constitution)

| Token | Hex | Use |
|---|---|---|
| `bg` | `#131314` | app background, splash, behind edge-to-edge bars |
| `surface` | `#1C1C1E` | elevated cards (stats card, smart wallets card, sheets) |
| `surface-2` | `#262629` | interactive pills, chips (unselected), Wallet pill |
| `surface-3` | `#2E2E32` | pressed state, icon placeholder |
| `hairline` | `rgba(255,255,255,0.06)` | 1 px dividers between rows, chip outlines |
| `text` | `#F4F3EF` | primary text, prices |
| `text-muted` | `#9E9D99` | secondary lines ("3 smart wallets bought", "1h", labels) |
| `text-faint` | `#5F6163` | inactive tabs/nav icons, captions |
| `accent` | `#61EE81` | primary button fill, active tab underline, active nav item, selected chip outline, "Following" pill text |
| `accent-ink` | `#0C1A10` | text on `accent` button ("Review buy · $20") |
| `accent-tint` | `#15281D` | selected chip / outlined accent button background |
| `up` | `#87DB7F` | +% change, Safe text, +$ profit |
| `down` | `#F75F6E` | −% change, losses |
| `safe-bg` / `safe-fg` | `#254920` / `#B7F99B` | Safe pill |
| `risky-bg` / `risky-fg` | `#4C461C` / `#F2C14E` | Risky pill |
| `danger-bg` / `danger-fg` | `#65272D` / `#FFB3B9` | Danger pill |
| `unknown-bg` / `unknown-fg` | `#2E2E32` / `#9E9D99` | Unknown pill |
| `seeker` | `#C8F169` | Seeker verified badge text |

No gradients except the token chart fill (line colour → transparent, 24% → 0%). No drop
shadows. No card borders thicker than the hairline.

## Typography

Fonts: **Inter** (400, 500, 600, 700) for everything; **Instrument Serif** (400) only for
editorial moments listed in UI_CONSTITUTION Part C.3. All numbers use
`fontVariant: ['tabular-nums']` via the `<Num>` component.

| Style | Font / size / weight / line | Use (reference) |
|---|---|---|
| `hero-serif` | Instrument Serif 48 / 400 / 52 | Portfolio today balance, share card |
| `title-xl` | Inter 32 / 700 / 38 | "Pulse" app title (panel 1), token price "$0.0421" (panel 2) |
| `title` | Inter 22 / 700 / 28 | token symbol "KITE" in header, section titles "Top smart wallets" |
| `headline` | Inter 18 / 600 / 24 | tab labels active, card titles, "Recent smart trade" |
| `body-strong` | Inter 17 / 600 / 22 | row symbol "KITE", wallet name "orca.skr" |
| `body` | Inter 15 / 400 / 20 | row price, inactive tab labels, form labels ("Take-profit") |
| `label` | Inter 14 / 600 / 18 | pills ("Safe"), chips ("$20"), buttons small ("Follow") |
| `caption` | Inter 13 / 400 / 17 | sub-lines ("3 smart wallets bought", "1h", "40 SOL · 2 min ago") |
| `micro` | Inter 11 / 500 / 14 | bottom nav labels, "Data by CoinGecko" |
| `button` | Inter 18 / 700 / 22 | primary button text |

## Spacing, shape, sizes
- 4-pt grid. **Screen margin 20.** Section gap 16–24. Inside cards 16.
- Feed row: height ~104 (two-line right column), icon 52 circle, chevron right; rows split by
  `hairline`, no card around each row (panel 1).
- Radii: primary button 16, cards 18, chips 12, pills 999 (Safe/Risky/Danger, Wallet,
  Follow/Following, "4% above entry").
- Primary button height 52 (panel 2 "Review buy · $20"); outlined accent button 52 (panel 3
  "Review $20 buy": 1.5 px accent border, `accent-tint` fill, accent text).
- Chips: height 40, equal width in a row of 4 ($10 · $20 · $50 · Max), selected = accent 1.5 px
  outline + `accent-tint` fill.
- Touch targets ≥ 48. Header height 64 + status inset. Bottom nav 64 + nav inset, frosted.

## Motion (src/shared/motion.ts)
- `SPRING = { stiffness: 380, damping: 33, mass: 1 }` — sheets, expanding cards, tab underline
  slide, chip selection.
- Press: scale 0.98 with SPRING, `Haptics.selectionAsync()` on press-in.
- Live price change: number cross-fades (120 ms); row background flashes `up`/`down` at 8%
  for 300 ms. Tabular figures so nothing shifts.
- Screen transitions: native stack slide (default); sheets use SPRING.
- Haptics: selection on chips/rows/tabs; `notificationAsync(Success)` on confirmed trade and
  correct call; `Warning` on Danger confirm.
- Respect "Remove animations" (AccessibilityInfo.isReduceMotionEnabled) → no flashes, instant sheets.

## Components (src/shared/ui/)

| Component | Spec (reference) |
|---|---|
| `Num` | Text with tabular-nums; props `value`, `kind` (price/percent/money/amount), colour by sign |
| `Pressable` | scale 0.98 + haptic, used by every tappable |
| `AppHeader` | title-xl "Pulse" left, `WalletPill` right (panel 1, 3) |
| `WalletPill` | `surface-2` pill, wallet icon, "Wallet", status dot (accent = connected, faint = guest) → opens account sheet |
| `UnderlineTabs` | Trending / New / Smart money; active = text + 3 px accent underline (rounded), slides with SPRING; full-width hairline under the row |
| `TokenRow` | icon 52 · symbol (body-strong) + price (body, muted) · change (up/down, label) + "1h" caption · SafetyPill + reason caption (2 lines max) · chevron (panel 1) |
| `SafetyPill` | Safe / Risky / Danger / Unknown pill colours above; optional score shown on token screen only |
| `TokenHeader` | back arrow · icon 44 · symbol (title) + name (caption) · star (watchlist) (panel 2) |
| `PriceLine` | price title-xl + change pill (`safe-bg` style for up, `danger-bg` for down) "+38% (1h)" |
| `LineChart` | react-native-svg area line, `up` or `down` colour by period change, gradient fill; range chips 1h · 4h · 1D · 7D · 30D, selected = accent-tint pill (panel 2) |
| `StatsCard` | `surface` card: shield + "Safe" (large label) │ Liquidity $1.2M │ Top 10 hold 18%, vertical hairlines (panel 2) |
| `InfoRow` | `surface` rounded row with ⓘ + text: "9% above wallet entry" (late meter) |
| `AmountChips` | $10 · $20 · $50 · Max (panel 2) |
| `SettingRow` | label + ⓘ left, value (accent for TP/SL) + chevron right, hairline between (panel 2: Take-profit +50% › / Stop-loss −20% › / Pulse fee $0.00) |
| `PrimaryButton` | accent fill, accent-ink text, radius 16, height 52 |
| `OutlineAccentButton` | panel 3 "Review $20 buy" |
| `FollowButton` | outlined white pill "Follow" / accent-tint pill "Following" with accent text (panel 3) |
| `RankRow` | rank number · name · +$ profit (up) · FollowButton (panel 3) |
| `SmartTradeCard` | people icon · "orca.skr bought ZAP" · "40 SOL · 2 min ago" · "4% above entry" pill (panel 3) |
| `SourceFooter` | CoinGecko mark + "Data by CoinGecko" centred above the nav (all panels) |
| `BottomNav` | Discover · Smart Money · Portfolio · Alerts; outline icons; active = accent icon + label; frosted (BlurView) |
| `ReceiptSheet` | calm receipt before signing (SCREENS "Review receipt"), Details accordion collapsed |
| `StateView` | skeleton rows / empty / error / stale banner |

## Icons and images
- Icons: one outline set, 1.75 px stroke, 24 px (`@expo/vector-icons` Ionicons outline or Lucide via
  `lucide-react-native` — pick one, D-24: Lucide). No filled icons except the status dot.
- Token icons: `expo-image`, memory-disk cache, 150 ms crossfade, circular, letter fallback.

## Logo and splash
- Mark: a single pulse line with an upward tick, `accent` on `bg`.
- App icon: mark on `bg`; adaptive icon background `#131314`; monochrome variant.
- Splash: mark 96 dp centred on `#131314`, wordmark "Pulse" (Inter 700) under it.
- Assets (P4): `icon.png` 1024, adaptive foreground/background/monochrome, `splash-icon.png`,
  notification small icon (white on transparent, 96 px).

## Copy rules
- Plain words. "Sell half", "Review buy · $20", "4% above entry".
- Numbers: `+38%`, `−6%` (real minus), `$1.2M`, `₹2,340`, `4,812 KITE`, `$0.0421`.
- Times: "2 min ago", candle times local "14:35".
- "Not financial advice" in onboarding, token screen bottom and settings.
