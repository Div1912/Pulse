#!/usr/bin/env bash
# Start the Versus Sandbox harness (local only). Fails closed: wrong or missing artifacts stop it before it binds.
#
#   bash sandbox/run-harness.sh          # build + run on 127.0.0.1:8788
#   bash sandbox/run-harness.sh --test   # run the acceptance tests first (evidence in sandbox/evidence/)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/sandbox/.env.harness"
ART="$ROOT/sandbox/artifacts"

# shellcheck disable=SC1091
[ -f "$HOME/.cargo/env" ] && source "$HOME/.cargo/env"
for d in "$HOME"/.local/share/agave/*/solana-release/bin; do [ -d "$d" ] && PATH="$d:$PATH"; done
export PATH

if [ ! -f "$ENV_FILE" ]; then
  echo "Missing $ENV_FILE. Copy sandbox/harness.env.example to sandbox/.env.harness and set VERSUS_SANDBOX_TOKEN." >&2
  exit 2
fi
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

for f in phoenix_eternal-mainnet.so phoenix_ember_program-mainnet.so phoenix_hawkeye-mainnet.so phoenix_flight-mainnet.so; do
  if [ ! -f "$ART/$f" ]; then
    echo "Missing $ART/$f. Run: node sandbox/scripts/fetch-phoenix-programs.mjs" >&2
    exit 2
  fi
done

export RISE_SDK_LOCALNET_REQUIRE_PROGRAMS=1
export RISE_SDK_LOCALNET_ETERNAL_SO="$ART/phoenix_eternal-mainnet.so"
export RISE_SDK_LOCALNET_EMBER_SO="$ART/phoenix_ember_program-mainnet.so"
export RISE_SDK_LOCALNET_HAWKEYE_SO="$ART/phoenix_hawkeye-mainnet.so"
export RISE_SDK_LOCALNET_FLIGHT_SO="$ART/phoenix_flight-mainnet.so"
[ -f "$ART/phoenix_flicker-mainnet.so" ] && export RISE_SDK_LOCALNET_FLICKER_SO="$ART/phoenix_flicker-mainnet.so"
unset PHOENIX_MAINNET_BPF_PROGRAMS
export VERSUS_SANDBOX_PROGRAMS_LOCK="$ROOT/sandbox/phoenix-programs.lock.json"
export VERSUS_GUARD_SO="$ROOT/programs/spread-guard/target/deploy/pulse_spread_guard.so"
export VERSUS_SANDBOX_DB_PATH="${VERSUS_SANDBOX_DB_PATH:-$ROOT/.sandbox/sessions}"
export PULSE_GIT_SHA="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)"

echo "==> Building the Spread Guard (SBF)"
cargo build-sbf --manifest-path "$ROOT/programs/spread-guard/Cargo.toml" >/dev/null
sha256sum "$VERSUS_GUARD_SO"

MANIFEST="$ROOT/sandbox/phoenix-harness/Cargo.toml"
if [ "${1:-}" = "--test" ]; then
  echo "==> Acceptance tests (real Phoenix programs + real Guard, no skips)"
  mkdir -p "$ROOT/sandbox/evidence"
  cargo test --release --locked --manifest-path "$MANIFEST" -- --test-threads=1 2>&1 | tee "$ROOT/sandbox/evidence/acceptance-$(date +%Y%m%d-%H%M%S).txt"
fi

echo "==> Harness on ${VERSUS_SANDBOX_HARNESS_BIND:-127.0.0.1:8788}"
exec cargo run --release --locked --manifest-path "$MANIFEST"
