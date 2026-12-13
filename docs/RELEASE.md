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

## 3. Push notifications (Firebase and EAS)

Without this, alerts still appear in the Alerts tab but nothing buzzes the phone.

1. `npx eas-cli login`, then in `D:\pulse`: `npx eas-cli init`. This creates the EAS project id the app needs to get a push
   token.
2. In the Firebase console create an Android app with the package name from `app.json` (`android.package`). Download
   `google-services.json` into the project root and add `"googleServicesFile": "./google-services.json"` under
   `expo.android` in `app.json`. Upload the FCM v1 service-account key to EAS (`eas credentials`).
3. The package name is still `com.anonymous.pulse`. Change it in `app.json` before the first release build if you want a
   proper id, and use the same one in Firebase. A new id installs as a separate app.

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
