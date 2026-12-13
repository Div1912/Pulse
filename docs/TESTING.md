# Pulse — Testing

"Done" means it works on a real phone against mainnet. Pure rules are unit-tested on the
server; everything else is checked on the device with the lists below.

## 1. Unit tests (server, vitest) — write with the rule, before wiring routes

| File | Cases |
|---|---|
| `rules/safety.test.ts` | one case per row of PRODUCT §7.1; order of precedence (Danger beats Risky); missing field → Unknown; data age > 5 min → Unknown; no 1 h history → that check skipped; allowlisted majors |
| `rules/price-check.test.ts` | 2.9% ok, 3.0% ok, 3.1% refused; zero/missing CoinGecko price → refused with "no price" |
| `rules/cost.test.ts` | breakdown sums to total; Pulse fee always 0; amounts in base units round-trip |
| `rules/late.test.ts` | 3 real wallet buys copied as fixtures, compared to hand calculation; colour bands at 4.99/5/20/20.01%; negative late; sold > 50% warning |
| `rules/predict.test.ts` | next candle math for 1/5/10 at boundaries; lock at open−10 s (accept at −10.000 s, refuse at −9.999 s); 10-min = two 5-min candles; up/down/tie/no-trade; points ×2 genesis; streak reset on loss, unchanged on void; one call per window |
| `auth.test.ts` | SIWS: wrong domain, reused nonce, expired payload, key not matching address → all rejected |

Run: `cd server && npm test`. Must be green before each deploy.

## 2. Must-pass tests (from Rev 4.1 §10)

| Area | Must pass |
|---|---|
| Feed | Trending, New and Smart-money tabs load real tokens in < 2 s from cache; labels match the rules; "Unknown" when data is missing |
| Buy and sell | A $2–5 buy and sell on mainnet; cost shown before signing; refused if Jupiter and CoinGecko differ by > 3% |
| TP/SL | An OCO order is created (≥ $10) and visible; cancelling works; a trailing stop is created |
| Alerts | Held-token alert within 10 s of the move; Sell half opens a ready sell; followed-wallet buy alerts within 60 s |
| Late meter | Matches a hand calculation for three real wallet buys |
| Profit | Today's profit matches CoinGecko wallet PnL; rupee value matches the CoinGecko rate |
| Predict | 20 calls on 1 and 5 min settle to match CoinGecko candles by hand; calls after the lock refused; a no-trade candle refunds |
| Mobile | Clean APK install; Fake Wallet and a Seeker; cancel in the wallet; offline mid-trade; notifications denied |
| Release | No secrets in the APK; attribution on every data screen; README steps work on a clean machine |

## 3. Device checklist — onboarding and auth

- [ ] Cold start, first launch → splash ≤ 1.5 s → slide 1
- [ ] Skip jumps to slide 3; swipe works both ways
- [ ] "Look around first" → feed in guest mode; Buy/Predict/Follow ask to connect; after
      connecting, returns to the same screen
- [ ] Connect with Fake Wallet; connect with Phantom/Solflare; connect on Seeker
- [ ] Cancel in the wallet chooser → back on S2, no error
- [ ] No wallet installed → install message
- [ ] Sign in: new wallet → setup; existing wallet → feed
- [ ] Cancel the sign message → stays on S3
- [ ] Setup: currency default ₹ on Indian locale; notifications allow / deny both continue
- [ ] Kill and reopen → straight to feed, no wallet launch
- [ ] Sign out → onboarding connect screen; other wallet signs in as a new account
- [ ] Genesis holder sees badge + 2× note; non-holder doesn't

## 4. Device checklist — core

- [ ] Feed: all tabs, pull to refresh, data age shown, stale banner when backend stopped
- [ ] Token: chart timeframes, safety checklist matches API, copy contract
- [ ] Buy: chips, ₹/$ display, cost box, exits default on ≥ $10 and disabled < $10
- [ ] Danger token → second confirm repeats reason
- [ ] Quote waits > 20 s → re-quote before wallet
- [ ] Cancel in wallet during buy → sheet returns, no error
- [ ] Airplane mode after signing → clear "check your connection" with signature if known
- [ ] Exits: step 2 explained; exit editor shows status; cancel exits
- [ ] Sell 25/50/100%; sell with active exits (per Q-03 outcome)
- [ ] Predict: countdown matches server time; lock at 10 s; one call per window; result push
- [ ] Alerts: N1 buttons on lock screen; N3 Buy $20 opens pre-filled buy with late meter
- [ ] Portfolio: ₹ and $; nudge for no-exit positions; lookup any address read-only
- [ ] Widget shows today's profit and streak; share card image correct
- [ ] Daily loss limit blocks buys, never sells

## 5. Quality bar
Cold start < 2 s with cached data · buy confirmed within 3 s after signing · held-token
alerts within 10 s · zero known bugs at submission · every number shows source and age.

## 6. Release checks
```
# secrets scan of the release APK
unzip -o app-release.apk -d /tmp/apk && grep -rIl -E "CG-[A-Za-z0-9]{10,}|x-api-key|helius-rpc.com/\?api-key|JUPITER|COINGECKO_API_KEY" /tmp/apk || echo clean
# also grep the JS bundle
strings /tmp/apk/assets/index.android.bundle | grep -E "api-key|CG-" || echo clean
```
- [ ] Attribution "Data by CoinGecko" on Feed, Token, Predict, Wallets, Portfolio, Lookup
- [ ] `dev.tsx` and template tools removed
- [ ] README judge path works on a clean phone

## 7. 2-minute judge path (top of README)
1. Install the APK, tap Connect (Seeker, Fake Wallet or any MWA wallet), sign in.
2. Scroll the live feed: real Solana tokens with safety labels from CoinGecko. No funds needed.
3. Make a 1-minute call on any token; get the result by push a minute later. No funds needed.
4. Open Smart wallets and follow one; open Portfolio → Look up any wallet to see real profit.
5. Optional, with $2 of SOL: buy a Safe token, then sell it. Signatures shown on screen.
   (TP/SL needs $10+.)

## 8. 3-minute demo script

| Time | On screen | Say |
|---|---|---|
| 0:00–0:15 | Lock screen: "$X −18% in 20 min, liquidity pulled 35%" → Sell half → fingerprint → sold | This alert just saved me money. That's Pulse. |
| 0:15–0:50 | Feed: Trending, labels; tap a Danger token, see why | Every Solana token, checked by CoinGecko data before you buy. |
| 0:50–1:35 | Buy $20 of a Safe token, TP +50% / SL −20%, full cost, no app fee, signed in Seeker wallet | One tap to buy, exits set at the same time, no app fee. |
| 1:35–2:05 | Smart wallets by real profit; alert "orca.skr bought, you'd be 4% late" → copy | Follow traders who actually make money, and see if you're late. |
| 2:05–2:35 | Predict: 1-min UP → candle closes → push "Right! Streak 7"; weekly rank | Not buying? Call the next candle and build a record. |
| 2:35–2:45 | Portfolio + widget: today's profit in ₹, streak | Your profit and your record, one glance away. |
| 2:45–3:00 | Name, line, "Data by CoinGecko", signatures | Pulse. Know first. Exit first. |

Only real alerts and trades. If one doesn't fire while recording, wait or re-record — never stage.
