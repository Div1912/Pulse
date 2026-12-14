# pulse_markets (Layer 2: Pulse Exclusive markets)

Anchor program for parimutuel markets. See `docs/PREDICT_PLAN.md` section 3.

- `src/math.rs`: payout, fee, odds, battle and target winners (pure, unit-tested).
- `src/oracle.rs`: reads Pyth `PriceUpdateV2` accounts (fully verified only) without the Pyth SDK.
- `src/lib.rs`: instructions and account checks.
- `idl/pulse_markets.json`: IDL used by the server client. Regenerate after any change to instructions or accounts.

## Test (no Solana toolchain needed)

    cargo test

## Build and deploy to devnet (needs Rust, Solana CLI and Anchor CLI)

    anchor keys sync          # writes your program id into lib.rs and Anchor.toml
    anchor build
    anchor deploy --provider.cluster devnet
    cp target/idl/pulse_markets.json idl/

Then set `PULSE_MARKETS_PROGRAM_ID` in `server/.env`. Devnet only until audited.
