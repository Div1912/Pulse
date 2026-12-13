# Pulse — Screen wireframes

Layouts for every screen in `PRODUCT.md §4`, in the order the user meets them. Behaviour and
rules are in PRODUCT.md; this file is only layout. Tickers and numbers are made up.

**Reference-locked screens:** T1 Discover, S5 Token (+ buy), T3 Smart Money match
`refs/pulse-triptych-discover-token-smartmoney.png` panels 1–3 exactly — the image wins over
the ASCII below. T4 Portfolio takes its hero + list style from
`refs/wallet-home-portfolio-style.png`. Screens with no reference follow the same tokens and
components (`DESIGN_SYSTEM.md`) and add nothing extra (`UI_CONSTITUTION.md`).

## Navigation map

```
S0 Splash ─┬─ first launch ──► S1 Onboarding ─► S2 Connect ─► S3 Sign in ─┬─ new ─► S4 Setup ─► T1
           │                         └─ Look around first ─► T1 (guest)   └─ existing ─► T1
           ├─ valid session ─► T1 Discover
           ├─ wallet, no session ─► S3
           └─ notification action ─► S9 Sell / S5 Token (buy) / S12 Wallet …

Bottom nav:  T1 Discover │ T3 Smart Money │ T4 Portfolio │ T5 Alerts     header: "Wallet ●" pill → account sheet (S14)
T1 ─► S5 Token (buy inline) ─ Review buy ─► S6 Receipt ─(Danger)► S7 ─► wallet ─► S8 Result
              ├─► S11 Predict (entry: Q-06)        └─► S9 Sell      └─► S10 Exits (TP / SL rows)
T3 ─► S12 Wallet ─► "Review $20 buy" ─► S6 Receipt (with "x% above entry")
T4 ─► S10 Exits · S15 Lookup · S16 Share
```

## S0 Splash
```
┌──────────────────────┐
│                      │
│                      │
│        ╱╲  ╱         │   pulse mark, brand colour
│    ───╯  ╲╱          │
│        Pulse         │
│                      │
│   ─────────          │   thin progress line only if boot > 1 s
└──────────────────────┘
```

## S1 Onboarding (3 slides)
```
┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐
│                Skip  │ │                Skip  │ │                      │
│  ┌────────────────┐  │ │  ┌────────────────┐  │ │  ┌────────────────┐  │
│  │ $KITE +38% Safe│  │ │  │ PULSE · NOW    │  │ │  │  Streak 🔥 6    │  │
│  │ $ORBIT  Danger │  │ │  │ $ORBIT −18%    │  │ │  │ [ UP ] [DOWN]  │  │
│  └────────────────┘  │ │  │[Sell all][half]│  │ │  └────────────────┘  │
│                      │ │  └────────────────┘  │ │                      │
│  See it first        │ │  Exit first          │ │  Call the next candle│
│  Live Solana feed.   │ │  Set TP and SL when  │ │  1, 5 or 10 minutes. │
│  Every token gets a  │ │  you buy. Sell       │ │  Points only — free, │
│  safety check.       │ │  straight from the   │ │  nothing to buy.     │
│                      │ │  alert.              │ │                      │
│      ● ○ ○           │ │      ○ ● ○           │ │ [   Connect wallet  ]│
│                      │ │                      │ │   Look around first  │
│                      │ │                      │ │ Pulse never holds    │
│                      │ │                      │ │ your keys. Not fin.  │
└──────────────────────┘ └──────────────────────┘ └──────────────────────┘
```

## S2 Connect · S3 Sign in · S4 Setup
```
┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐
│ ←                    │ │ ←                    │ │ Welcome, orca.skr    │
│ Connect your wallet  │ │ Sign in to Pulse     │ │ [Seeker verified ·   │
│                      │ │                      │ │  2× points]          │
│ 🔒 Keys stay in your │ │   ◉ 7xQp…f3Lm        │ │                      │
│    wallet. Pulse     │ │                      │ │ Show money in        │
│    can't move funds. │ │ Sign a message to    │ │ [ ₹ Rupees | $ Dollars]
│ 👆 You approve every │ │ prove this wallet is │ │                      │
│    trade.            │ │ yours. Free, moves   │ │ ┌ Alerts ──────────┐ │
│ 0  No app fee.       │ │ no funds.            │ │ │Sell button when  │ │
│                      │ │                      │ │ │your coin drops   │ │
│                      │ │                      │ │ │[Turn on alerts]  │ │
│ [Connect with Seeker]│ │ [      Sign in     ] │ │ └──────────────────┘ │
│   (or Connect wallet)│ │ Use a different      │ │ Daily loss limit     │
│  Look around first   │ │ wallet               │ │ (Off)($20)($50)($100)│
└──────────────────────┘ └──────────────────────┘ │ [       Start      ] │
                                                  └──────────────────────┘
```

## T1 Discover (reference panel 1)
```
┌──────────────────────────┐
│ Pulse          [▭ Wallet●]│  title-xl · WalletPill
│ Trending   New   Smart money
│ ▔▔▔▔▔▔▔▔ ───────────────── │  accent underline + hairline
│ (◆) KITE     +38%  (Safe)    › │
│     $0.0421   1h   3 smart wallets
│                    bought
│ ─────────────────────────│  hairline
│ (⚡) ZAP      +12%  (Safe)   › │
│     $0.0118   1h   Whale bought 40 SOL
│ (🐸) FROG     +71%  (Risky)  › │
│     $0.0037   1h   Top 10 hold 58%
│ (🪐) ORBIT   +240%  (Danger) › │
│     $0.0984   1h   Liquidity down 35%
│ (🍃) MOSS     −6%   (Safe)   › │
│     $0.0215   1h   Stable liquidity and volume
│                          │
│     ◐ Data by CoinGecko  │
│ ⌂Discover ⚇Smart ⧉Portfolio 🔔Alerts │  frosted bar, active = accent
└──────────────────────────┘
```
No cards around rows, no banners, no search bar (not in reference).

## S5 Token + buy (reference panel 2)
```
┌──────────────────────────┐
│ ←  (◆) KITE            ☆ │  TokenHeader
│        KITE              │
│ $0.0421  [+38% (1h)]     │  title-xl + change pill
│   ╱╲╱‾╲_╱‾╲╱‾‾╲╱‾‾‾╱‾╲╱  │  LineChart, green, gradient fill
│ [1h]  4h   1D   7D   30D │
│ ┌──────────────────────┐ │
│ │ 🛡 Safe │ Liquidity │ Top 10 hold │  StatsCard
│ │         │ $1.2M     │ 18%         │
│ └──────────────────────┘ │
│ ┌ ⓘ 9% above wallet entry ┐  InfoRow (late meter; only if smart wallets bought)
│ Buy amount               │
│ ($10) [$20] ($50) (Max)  │  AmountChips
│ Take-profit ⓘ      +50% ›│  SettingRow → S10-style picker sheet
│ Stop-loss ⓘ        −20% ›│
│ Pulse fee ⓘ        $0.00 │
│ [   Review buy · $20   ] │  PrimaryButton → S6 receipt
│     ◐ Data by CoinGecko  │
│ bottom nav               │
└──────────────────────────┘
```
Below the fold (scroll), only if applicable: "Your position" block with **Sell** and
exit status; Predict entry per Q-06. Tapping the Safe/Risky/Danger cell expands the full safety
checklist (SPRING) — the expansion is part of the stats card, not a new card.
Under $10, TP/SL rows show "Needs $10+" in `text-faint` and are disabled.

## S6 Review receipt · S7 Danger confirm · S8 Result
```
┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐
│ Review buy        ✕  │ │ Danger               │ │        ✓             │
│                      │ │ Liquidity fell 35%   │ │ Bought 4,812 KITE    │
│ You pay              │ │ in the last hour.    │ │ for $20.00           │
│   $20.00  (0.34 SOL) │ │ You could lose all   │ │ TP +50% · SL −20% set│
│ You receive          │ │ of this.             │ │ ▸ Details            │
│   ≈ 4,812 KITE       │ │ [      Cancel      ] │ │ [       Done       ] │
│ ─────────────────────│ │   Buy anyway         │ └──────────────────────┘
│ Network fee   $0.01  │ └──────────────────────┘
│ Jupiter fee   $0.02  │
│ Pulse fee     $0.00  │
│ Exits  TP +50% SL −20%
│ ▸ Details (route, price impact, slippage, tx)  │  collapsed accordion
│ [ Confirm in wallet ]│
│ Then: set exits (step 2 of 2)                  │
└──────────────────────┘
```
Calm receipt: two big lines (pay / receive), fees as quiet rows, nothing hex outside Details.

## S9 Sell sheet · S10 Exit editor
```
┌──────────────────────┐ ┌──────────────────────┐
│ Sell $ORBIT      ✕   │ │ Exits · $KITE    ✕   │
│ (25%)[50%](100%)     │ │ Now $0.0421          │
│ Get [SOL] USDC       │ │ TP $0.0632  (+50%)   │
│ You sell  2,100 ORBIT│ │ SL $0.0337  (−20%)   │
│ You get ≈ 0.14 SOL   │ │ Status: active       │
│ cost rows …          │ │ (Edit) = cancel+new  │
│ ⓘ TP/SL cancels first│ │ [  Cancel exits    ] │
│ [     Sell half    ] │ └──────────────────────┘
└──────────────────────┘
```

## Predict hub · S11 Prediction screen
No reference image yet, and Predict is not in the reference nav (Q-06). Build with the same
tokens: UP button = accent fill, DOWN = `danger-bg` fill with `danger-fg` text, countdown in
tabular Inter, chips like AmountChips. No emoji in the real UI (the 🔥 below is only a marker
for "streak").
```
┌──────────────────────┐ ┌──────────────────────┐
│ Predict  🔥6 · 140pts│ │ ← Predict $KITE  🔥6 │
│ Weekly rank #212  >  │ │ (1 min)[5 min](10min)│
│ Your tokens          │ │ ┌──────────────────┐ │
│  $KITE  $ZAP  SOL    │ │ │ ▮ ▮▮ ▮  ▯ live   │ │
│ Hot to call          │ │ └──────────────────┘ │
│  $JUP  $BONK  SKR    │ │ Next 5-min candle    │
│ Recent               │ │ starts in 0:41       │
│ ✓ KITE 5m UP  +10    │ │ Momentum: buyers 64% │
│ ✗ ZAP 1m DOWN   0    │ │ [  UP  ]  [ DOWN ]   │
│ ↺ SOL 1m refunded    │ │ Accuracy 5m 61%·84   │
│ Data by CoinGecko    │ │ Points only · nothing│
└──────────────────────┘ │ to buy               │
                         │ Buy $KITE instead    │
                         └──────────────────────┘
```

## T3 Smart Money (reference panel 3) · S12 Wallet profile
The reference shows this as the **Smart money tab of Discover** and as the **Smart Money**
nav item; both render the same content (D-22).
```
┌──────────────────────────┐ ┌──────────────────────┐
│ Pulse          [▭ Wallet●]│ │ ← orca.skr [Seeker]  │
│ Trending   New   Smart money │ +$48.2k 30d · 71% win│
│                  ▔▔▔▔▔▔▔▔ │ │ 212 trades           │
│ ┌──────────────────────┐ │ │ [     Following    ] │
│ │ Top smart wallets (30-day profit)              │ │ Recent trades        │
│ │ 1 orca.skr  +$48.2k [Following] │ │ BUY ZAP 40 SOL · 2m  │
│ │ 2 7xQp…f3Lm +$19.6k ( Follow )  │ │ (4% above entry)     │
│ │ 3 degen.skr +$12.9k ( Follow )  │ │ SELL FROG · sold 60% │
│ └──────────────────────┘ │ │ ◐ Data by CoinGecko  │
│ ┌──────────────────────┐ │ └──────────────────────┘
│ │ Recent smart trade   │ │
│ │ ⚇ orca.skr bought ZAP  (4% above entry)        │
│ │   40 SOL · 2 min ago │ │
│ │ [ Review $20 buy ]   │ │  OutlineAccentButton → S6 receipt
│ └──────────────────────┘ │
│     ◐ Data by CoinGecko  │
└──────────────────────────┘
```
Top predictors (PRODUCT T3) appear as a second ranked list **only if Q-06 says so**; not in
the reference.

## T4 Portfolio (style from refs/wallet-home-portfolio-style.png) · S16 Share card
```
┌──────────────────────────┐ ┌──────────────────────┐
│ Pulse          [▭ Wallet●]│ │ ┌──────────────────┐ │
│                          │ │ │ Pulse · 13 Dec   │ │
│ ₹2,340                   │ │ │ +₹2,340 (serif)  │ │  hero-serif
│ +$26.40 (+6.8%) Today    │ │ │ +$26.40          │ │  up colour + muted "Today"
│                          │ │ │ Best: KITE +38%  │ │
│ Positions                │ │ │ Calls 61% · 6    │ │
│ (◆) KITE          +$14.20│ │ │ Data by CoinGecko│ │
│   $0.0421 · +38%  4,812 KITE│ └──────────────────┘ │
│   TP +50% · SL −20%      │ │ ☐ Hide amounts       │
│ (⚡) ZAP           +$9.80 │ │ [      Share       ] │
│   Trailing 15%           │ └──────────────────────┘
│ (🍃) MOSS          −$2.10 │
│   No exit · Set one ›    │  the only nudge; no banners
│ [ Share today's card ]   │
│ Look up a wallet         │
│ ◐ Profit data by CoinGecko│
└──────────────────────────┘
```
Copied from the wallet reference: big balance + "Today" change line, list rows (icon · name ·
price · change · value · amount). **Not** copied: Buy/Swap/Send/Receive, promo banner, Money/APY,
floating + button.

## T5 Alerts
List of alerts (newest first) in the TokenRow style: icon · title ("ORBIT −18% in 20 min") ·
caption ("Liquidity pulled 35% · you hold $40 · 3 min ago") · inline pills **Sell half** /
**Sell all** (or **Review $20 buy** / View). Unread = accent dot. Settings for alert types sit
in the account sheet, not here.

## Lock-screen notifications · W1 Widget
```
┌──────────────────────────────┐   ┌────────────────────┐
│ PULSE · now                  │   │ Pulse · today 9:41 │
│ $ORBIT −18% in 20 min        │   │ +₹2,340            │
│ Liquidity pulled 35% · you   │   │ +$26.40 · 4 tokens │
│ hold $40                     │   │ $KITE +38% TP +50% │
│ [ Sell all ]   [ Sell half ] │   │ 🔥6 · 2 alerts     │
├──────────────────────────────┤   └────────────────────┘
│ PULSE · 2 min ago            │
│ orca.skr bought $ZAP · 40 SOL│
│ Safe · you'd be 4% late      │
│ [ Buy $20 ]   [ View ]       │
└──────────────────────────────┘
```

## Guest gate (bottom sheet)
```
┌──────────────────────┐
│ Connect your wallet  │
│ to buy, predict and  │
│ get alerts.          │
│ [  Connect wallet  ] │
│   Not now            │
└──────────────────────┘
```
