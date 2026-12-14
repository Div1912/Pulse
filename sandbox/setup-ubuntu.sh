#!/usr/bin/env bash
# One-time setup for the Versus Sandbox on Ubuntu (WSL on Windows works). Installs Rust and the Agave (Solana) SBF
# toolchain from their official release pages, builds the Spread Guard and runs its unit tests.
#
#   cd /mnt/d/pulse && bash sandbox/setup-ubuntu.sh
#
# Then: node sandbox/scripts/fetch-phoenix-programs.mjs (Windows or Ubuntu) and bash sandbox/run-harness.sh --test
set -euo pipefail

AGAVE_VERSION="${AGAVE_VERSION:-v4.4.2}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AGAVE_DIR="$HOME/.local/share/agave/$AGAVE_VERSION"

echo "==> System packages (build tools for Rust crates)"
if command -v apt-get >/dev/null; then
  sudo apt-get update -y
  sudo apt-get install -y build-essential pkg-config libssl-dev libudev-dev clang curl bzip2 git
fi

echo "==> Rust (rustup, stable)"
if ! command -v rustup >/dev/null; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
fi
# shellcheck disable=SC1091
source "$HOME/.cargo/env"
rustup toolchain install stable --profile minimal
rustc --version
cargo --version

echo "==> Agave $AGAVE_VERSION (solana CLI + cargo-build-sbf) from GitHub releases"
if [ ! -x "$AGAVE_DIR/solana-release/bin/cargo-build-sbf" ]; then
  mkdir -p "$AGAVE_DIR"
  curl -fsSL -o "$AGAVE_DIR/agave.tar.bz2" \
    "https://github.com/anza-xyz/agave/releases/download/$AGAVE_VERSION/solana-release-x86_64-unknown-linux-gnu.tar.bz2"
  tar xjf "$AGAVE_DIR/agave.tar.bz2" -C "$AGAVE_DIR"
  rm "$AGAVE_DIR/agave.tar.bz2"
fi
export PATH="$AGAVE_DIR/solana-release/bin:$PATH"
if ! grep -q "agave/$AGAVE_VERSION" "$HOME/.bashrc" 2>/dev/null; then
  echo "export PATH=\"$AGAVE_DIR/solana-release/bin:\$PATH\"" >>"$HOME/.bashrc"
fi
solana --version
cargo build-sbf --version

echo "==> Spread Guard: unit tests and SBF build"
cargo test --locked --manifest-path "$ROOT/programs/spread-guard/Cargo.toml"
cargo build-sbf --manifest-path "$ROOT/programs/spread-guard/Cargo.toml"
sha256sum "$ROOT/programs/spread-guard/target/deploy/pulse_spread_guard.so"

echo
echo "Done. Next:"
echo "  1. node sandbox/scripts/fetch-phoenix-programs.mjs   (read-only download of the Phoenix programs)"
echo "  2. cp sandbox/harness.env.example sandbox/.env.harness  and set VERSUS_SANDBOX_TOKEN"
echo "  3. bash sandbox/run-harness.sh --test                 (acceptance tests, then the harness on 127.0.0.1:8788)"
