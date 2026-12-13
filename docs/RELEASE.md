# Release checklist

What is left after the code is done. Do these in order. Nothing here is automated: each step needs one of your accounts.

## 1. Push the code

```powershell
cd D:\pulse
git push origin main
```

CI (types, lint, format, server tests) runs on GitHub. Fix anything red before building.

## 2. Deploy the server on Railway

1. New project → Deploy from GitHub repo → `Div1912/Pulse`. In the service settings set **Root Directory** to `server`.
   `server/railway.json` already sets the start command and the `/health` check.
2. Where the data lives. Preferred: **Supabase**. In the Supabase SQL editor run `server/supabase.sql` once (it creates the
   `kv` table with row level security on), then set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` below. The server then keeps
   users, follows, alerts, exits, trades and predictions in Supabase and survives deploys. If you skip Supabase, add a
   **Volume** mounted at `/data` and set `DATA_DIR=/data`; with neither, every deploy wipes that data.
3. Variables (Service → Variables). Never commit these:

   | Variable              | Value                                                                                          |
   | --------------------- | ---------------------------------------------------------------------------------------------- |
   | `COINGECKO_API_KEY`   | your CoinGecko key                                                                             |
   | `COINGECKO_PLAN`      | `pro` for a paid key, `demo` for a demo key                                                    |
   | `JUPITER_API_KEY`     | from developers.jup.ag/portal                                                                  |
   | `JWT_SECRET`          | a new random value: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `SUPABASE_URL`        | `https://<project>.supabase.co`                                                                |
   | `SUPABASE_SECRET_KEY` | the `sb_secret_...` key (never the publishable one, never in the app)                          |
   | `DATA_DIR`            | `/data` only if you use a volume instead of Supabase                                           |
   | `SOLANA_RPC_URL`      | a Helius or similar URL (the public one is rate-limited)                                       |
   | `SIWS_DOMAIN`         | `pulse`                                                                                        |

4. On start the log says `Storage: Supabase`. If it crashes with "Supabase answered 404 for the kv table", the SQL has not
   been run. Generate a public domain. Open `https://<domain>/health`: it must return `{"ok":true}`. Then
   `https://<domain>/feed?tab=trending` must return tokens. If it returns an error about the wallet endpoints, your
   CoinGecko plan does not include them (Portfolio, Smart Money and Alerts need it).

## 2b. Laptop as the server (until Railway)

The app already points at this laptop through `EXPO_PUBLIC_API_URL` in the app's `.env` (a LAN address like
`http://10.175.13.238:8787`). Phone and laptop must be on the same Wi-Fi.

1. Allow the port once (PowerShell as Administrator):
   `New-NetFirewallRule -DisplayName "Pulse server" -Direction Inbound -Protocol TCP -LocalPort 8787 -Action Allow`
2. `cd server && npm run dev`. The log must show `Storage: Supabase` and `Push: Firebase (pulse-dbd61)`.
3. Check from the phone's browser: `http://<laptop-ip>:8787/health` must answer. If not, it is the firewall or a different
   Wi-Fi.
4. The laptop IP changes with the network. Run `ipconfig`, and if it differs, update `EXPO_PUBLIC_API_URL` in `.env` and
   restart Metro with `npx expo start -c` (the value is baked in when the app is bundled).
5. Keep the laptop awake and plugged in (alerts and Predict settling run inside the server; when it sleeps they stop).
6. Only a debug / dev build may call plain `http://`. A preview or release APK blocks it, so build those after the server
   has an `https://` address (Railway, below).

## 3. Push notifications (straight through Firebase)

The server calls Firebase Cloud Messaging (FCM v1) itself. No Expo account or EAS project id is needed for push.
Without a service account, alerts still appear in the Alerts tab but nothing buzzes the phone.

Already done in the repo: Firebase project `pulse-dbd61`, Android app `com.div1912.pulse`, `google-services.json` in
the project root and referenced from `app.json`. The app sends its native FCM token when alerts are turned on.

1. Firebase console -> Project settings -> Service accounts -> Generate new private key. Save the JSON as
   `server/firebase-service-account.json` (the name contains `service-account`, so git ignores it). Never commit it.
2. Local: `server/.env` has `FIREBASE_SERVICE_ACCOUNT_FILE=./firebase-service-account.json`. Railway: paste the whole JSON
   into a variable called `FIREBASE_SERVICE_ACCOUNT` (no file needed).
3. On start the server log says `Push: Firebase (pulse-dbd61)`. If it says `not configured`, the file or variable is
   missing or unreadable.
4. Build the APK (section 4) so it includes `google-services.json`, install it, turn alerts on. The server sends a
   "Pulse alerts are on" push at once, which is the test.

Notes: pushes are FCM data messages, so the app draws them with their action buttons (Sell half / Sell all, Buy $20).
Open the app once after installing so it registers those buttons. If Firebase says a token is gone (app uninstalled), the server stops
pushing to it. Keys that were pasted anywhere outside this setup: delete and regenerate them after the hackathon.

## 4. Build the release APK

```powershell
npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://<your-railway-domain> --environment production
npx eas-cli build -p android --profile production
```

Download the APK from the build page and install it on the Seeker. The release build never shows the template `(dev)`
screens.

## 5. Test on the phone (nothing has been tested live yet)

1. Connect wallet, sign in. Open Portfolio: holdings appear (or "Nothing in this wallet yet").
2. Buy $10 of a Safe token with USDC. Then buy $10 with SOL. Check both appear in Portfolio and as Positions.
3. Sell half, then sell all, once for USDC and once for SOL.
4. Turn alerts on. Set exits on a held token. Follow a smart wallet.
5. Predict: make a 1-minute call, wait for the result and the push.
6. Share card, wallet lookup, guest mode (sign out, browse).

Write down every error message you see and send them back.

## 6. Before you submit (Tue 15 Dec 23:30 IST)

- Rotate the CoinGecko key you pasted in chat after the hackathon, and check `git log -p` shows no key (a scan of the
  tracked files found none).
- Make the repo public if the rules need it, and check the README renders.
- Record the 3-minute video from `docs/TESTING.md` (the demo script). Use real data, never staged trades.
- Submit the repo, the APK and the video on the hackathon page.
