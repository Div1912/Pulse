//! The pair intent the wallet signs. Everything the Guard enforces comes from here; nothing comes from mark prices.

use borsh::{BorshDeserialize, BorshSerialize};

use crate::error::GuardError;

pub const INTENT_VERSION: u8 = 1;
/// Ratio bounds are fixed-point with nine decimals: 1.0 == 1_000_000_000.
pub const RATIO_SCALE: u128 = 1_000_000_000;
/// The default Phoenix fixture uses one GTI and one ATB arena; mainnet may grow. Keep a hard cap for CPI buffers.
pub const MAX_ARENA_ACCOUNTS: u8 = 4;

#[derive(Clone, Copy, Debug, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
#[borsh(use_discriminant = true)]
#[repr(u8)]
pub enum Operation {
    /// Long leg A, short leg B. Both trader accounts must start flat.
    Open = 0,
    /// Reduce-only exit of exactly the approved lots on both legs; both must finish flat.
    Close = 1,
}

/// One approved pair. Leg A is always the asset the pair is long; leg B the asset it is short.
#[derive(Clone, Copy, Debug, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
pub struct PairIntent {
    pub version: u8,
    pub operation: Operation,
    /// Unique per wallet. A receipt PDA keyed by (wallet, nonce) makes a second use fail while the intent is live.
    pub nonce: u64,
    /// Last slot the intent may execute in. Also passed to Phoenix as each order's last valid slot.
    pub expiry_slot: u64,
    /// Isolated Phoenix subaccounts of the signing wallet (PDA index 0). Must be non-zero and different.
    pub subaccount_a: u8,
    pub subaccount_b: u8,
    /// Phoenix asset ids the two orderbooks must carry.
    pub asset_a: u32,
    pub asset_b: u32,
    /// Exact base lots per leg. Partial or zero fills fail.
    pub lots_a: u64,
    pub lots_b: u64,
    /// Worst acceptable price per leg in ticks: a ceiling when buying, a floor when selling.
    pub limit_ticks_a: u64,
    pub limit_ticks_b: u64,
    /// Open: maximum executed pA/pB. Close: minimum executed pA/pB. Nine decimals.
    pub ratio_bound_e9: u64,
    /// Open only: largest allowed |QA - QB| in quote lots. Ignored on close (a drifted pair closes its exact lots).
    pub residual_cap_quote_lots: u64,
    pub global_trader_index_count: u8,
    pub active_trader_buffer_count: u8,
}

impl PairIntent {
    /// Checks that need no accounts. `slot` is the current cluster slot.
    pub fn validate_static(&self, slot: u64) -> Result<(), GuardError> {
        if self.version != INTENT_VERSION {
            return Err(GuardError::UnsupportedVersion);
        }
        if slot > self.expiry_slot {
            return Err(GuardError::IntentExpired);
        }
        if self.asset_a == self.asset_b {
            return Err(GuardError::SameMarket);
        }
        if self.subaccount_a == 0 || self.subaccount_b == 0 || self.subaccount_a == self.subaccount_b {
            return Err(GuardError::SameTraderAccount);
        }
        if self.lots_a == 0 || self.lots_b == 0 {
            return Err(GuardError::ZeroLots);
        }
        if self.limit_ticks_a == 0 || self.limit_ticks_b == 0 {
            return Err(GuardError::BadLimitPrice);
        }
        if self.ratio_bound_e9 == 0 {
            return Err(GuardError::BadRatioBound);
        }
        if self.global_trader_index_count == 0
            || self.active_trader_buffer_count == 0
            || self.global_trader_index_count > MAX_ARENA_ACCOUNTS
            || self.active_trader_buffer_count > MAX_ARENA_ACCOUNTS
        {
            return Err(GuardError::BadArenaCount);
        }
        Ok(())
    }

    /// Signed base-lot change each leg must show: (A, B).
    pub fn expected_deltas(&self) -> Result<(i64, i64), GuardError> {
        let a = i64::try_from(self.lots_a).map_err(|_| GuardError::MathOverflow)?;
        let b = i64::try_from(self.lots_b).map_err(|_| GuardError::MathOverflow)?;
        Ok(match self.operation {
            Operation::Open => (a, -b),
            Operation::Close => (-a, b),
        })
    }

    /// Whether leg A buys. Open buys A and sells B; close sells A and buys B.
    pub fn a_is_bid(&self) -> bool {
        self.operation == Operation::Open
    }
}

/// Instruction discriminators, Anchor style: first 8 bytes of sha256("global:<name>").
pub mod discriminator {
    use super::sha2_const::Sha256;

    const fn disc(name: &str) -> [u8; 8] {
        let h = Sha256::new().update(name.as_bytes()).finalize();
        [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]]
    }

    pub const EXECUTE_PAIR: [u8; 8] = disc("global:execute_pair");
    pub const RECLAIM_RECEIPT: [u8; 8] = disc("global:reclaim_receipt");
}

/// Minimal const SHA-256 so discriminators are compile-time constants on every target.
mod sha2_const {
    pub struct Sha256 {
        state: [u32; 8],
        buf: [u8; 64],
        len: usize,
        total: u64,
    }

    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
        0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
        0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
        0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
        0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
        0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
        0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];

    impl Sha256 {
        pub const fn new() -> Self {
            Self {
                state: [
                    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
                ],
                buf: [0; 64],
                len: 0,
                total: 0,
            }
        }

        const fn compress(mut self) -> Self {
            let mut w = [0u32; 64];
            let mut i = 0;
            while i < 16 {
                w[i] = u32::from_be_bytes([
                    self.buf[i * 4],
                    self.buf[i * 4 + 1],
                    self.buf[i * 4 + 2],
                    self.buf[i * 4 + 3],
                ]);
                i += 1;
            }
            while i < 64 {
                let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
                let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
                w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
                i += 1;
            }
            let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut h] = self.state;
            i = 0;
            while i < 64 {
                let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
                let ch = (e & f) ^ (!e & g);
                let t1 = h
                    .wrapping_add(s1)
                    .wrapping_add(ch)
                    .wrapping_add(K[i])
                    .wrapping_add(w[i]);
                let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
                let maj = (a & b) ^ (a & c) ^ (b & c);
                let t2 = s0.wrapping_add(maj);
                h = g;
                g = f;
                f = e;
                e = d.wrapping_add(t1);
                d = c;
                c = b;
                b = a;
                a = t1.wrapping_add(t2);
                i += 1;
            }
            self.state[0] = self.state[0].wrapping_add(a);
            self.state[1] = self.state[1].wrapping_add(b);
            self.state[2] = self.state[2].wrapping_add(c);
            self.state[3] = self.state[3].wrapping_add(d);
            self.state[4] = self.state[4].wrapping_add(e);
            self.state[5] = self.state[5].wrapping_add(f);
            self.state[6] = self.state[6].wrapping_add(g);
            self.state[7] = self.state[7].wrapping_add(h);
            self.len = 0;
            self
        }

        pub const fn update(mut self, data: &[u8]) -> Self {
            let mut i = 0;
            while i < data.len() {
                self.buf[self.len] = data[i];
                self.len += 1;
                self.total += 1;
                if self.len == 64 {
                    self = self.compress();
                }
                i += 1;
            }
            self
        }

        pub const fn finalize(mut self) -> [u8; 32] {
            let bits = self.total * 8;
            self.buf[self.len] = 0x80;
            self.len += 1;
            if self.len > 56 {
                while self.len < 64 {
                    self.buf[self.len] = 0;
                    self.len += 1;
                }
                self = self.compress();
            }
            while self.len < 56 {
                self.buf[self.len] = 0;
                self.len += 1;
            }
            let lb = bits.to_be_bytes();
            let mut j = 0;
            while j < 8 {
                self.buf[56 + j] = lb[j];
                j += 1;
            }
            self = self.compress();
            let mut out = [0u8; 32];
            let mut k = 0;
            while k < 8 {
                let b = self.state[k].to_be_bytes();
                out[k * 4] = b[0];
                out[k * 4 + 1] = b[1];
                out[k * 4 + 2] = b[2];
                out[k * 4 + 3] = b[3];
                k += 1;
            }
            out
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn intent() -> PairIntent {
        PairIntent {
            version: 1,
            operation: Operation::Open,
            nonce: 7,
            expiry_slot: 100,
            subaccount_a: 1,
            subaccount_b: 2,
            asset_a: 1,
            asset_b: 2,
            lots_a: 10,
            lots_b: 20,
            limit_ticks_a: 5,
            limit_ticks_b: 5,
            ratio_bound_e9: 1,
            residual_cap_quote_lots: 0,
            global_trader_index_count: 1,
            active_trader_buffer_count: 1,
        }
    }

    #[test]
    fn discriminator_matches_sha256() {
        // sha256("global:execute_pair") computed independently.
        use sha2::Digest;
        let want = sha2::Sha256::digest(b"global:execute_pair");
        assert_eq!(discriminator::EXECUTE_PAIR, want[..8]);
        let want = sha2::Sha256::digest(b"global:reclaim_receipt");
        assert_eq!(discriminator::RECLAIM_RECEIPT, want[..8]);
    }

    #[test]
    fn static_checks() {
        assert_eq!(intent().validate_static(100), Ok(()));
        assert_eq!(intent().validate_static(101), Err(GuardError::IntentExpired));
        assert_eq!(
            PairIntent { version: 2, ..intent() }.validate_static(0),
            Err(GuardError::UnsupportedVersion)
        );
        assert_eq!(
            PairIntent { asset_b: 1, ..intent() }.validate_static(0),
            Err(GuardError::SameMarket)
        );
        assert_eq!(
            PairIntent {
                subaccount_b: 1,
                ..intent()
            }
            .validate_static(0),
            Err(GuardError::SameTraderAccount)
        );
        assert_eq!(
            PairIntent {
                subaccount_a: 0,
                ..intent()
            }
            .validate_static(0),
            Err(GuardError::SameTraderAccount)
        );
        assert_eq!(
            PairIntent { lots_b: 0, ..intent() }.validate_static(0),
            Err(GuardError::ZeroLots)
        );
        assert_eq!(
            PairIntent {
                limit_ticks_a: 0,
                ..intent()
            }
            .validate_static(0),
            Err(GuardError::BadLimitPrice)
        );
        assert_eq!(
            PairIntent {
                ratio_bound_e9: 0,
                ..intent()
            }
            .validate_static(0),
            Err(GuardError::BadRatioBound)
        );
        assert_eq!(
            PairIntent {
                global_trader_index_count: 5,
                ..intent()
            }
            .validate_static(0),
            Err(GuardError::BadArenaCount)
        );
    }

    #[test]
    fn deltas_follow_operation() {
        assert_eq!(intent().expected_deltas(), Ok((10, -20)));
        let close = PairIntent {
            operation: Operation::Close,
            ..intent()
        };
        assert_eq!(close.expected_deltas(), Ok((-10, 20)));
        assert!(!close.a_is_bid());
    }

    #[test]
    fn borsh_round_trip_and_unknown_operation() {
        let bytes = borsh::to_vec(&intent()).unwrap();
        assert_eq!(PairIntent::try_from_slice(&bytes).unwrap(), intent());
        let mut bad = bytes.clone();
        bad[1] = 9;
        assert!(PairIntent::try_from_slice(&bad).is_err());
    }
}
