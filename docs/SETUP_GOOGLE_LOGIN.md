# Google login and wallet backup: setup

Pulse signs people in with Google through Supabase Auth. The app never holds a Supabase key: it asks the Pulse server for the sign-in address, and the server checks the token that comes back.

## 1. Google Cloud (OAuth client)

1. console.cloud.google.com → create or pick a project → APIs & Services → OAuth consent screen (External, add your email as a test user while testing).
2. Credentials → Create credentials → OAuth client ID → type **Web application**.
3. Authorized redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`
4. Copy the Client ID and Client secret.

## 2. Supabase

1. Authentication → Providers → **Google** → turn on, paste the Client ID and secret, save.
2. Authentication → URL Configuration → Redirect URLs → add `pulse://auth-callback`.
3. `SUPABASE_URL` in `server/.env` must be the project URL (`https://<your-project>.supabase.co`). It is already used for storage.
4. Only if your project still signs tokens with a shared secret (older projects): Project Settings → API → JWT Secret → put it in `server/.env` as `SUPABASE_JWT_SECRET`. New projects use public signing keys and need nothing here.

Restart the server. `GET /auth/google/start` returns `{ "url": … }` when it is set up and a 503 when it is not.

## 3. On the phone

Nothing to install: the app opens the browser, and Supabase returns to `pulse://auth-callback` (the app's `pulse` scheme). Reload Metro. If you changed `app.json` scheme settings, run `npx expo prebuild` again.

## What the server stores

One row per Google account: the wallet address and an encrypted blob. The blob is encrypted on the phone with the person's passphrase, so the server (and Supabase, and Google) cannot read the wallet. The recovery phrase itself only ever lives in the phone's secure storage.
