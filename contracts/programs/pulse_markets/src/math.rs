//! Parimutuel payout math. Pure functions, no Solana types, so every rule is unit-tested on the host.

/// Basis points in 100%.
pub const BPS: u64 = 10_000;
/// Fees are capped at 5%.
pub const MAX_FEE_BPS: u16 = 500;

/// Fee taken from the losing pool only: `floor(losing_total * fee_bps / 10_000)`.
pub fn fee_of(losing_total: u64, fee_bps: u16) -> u64 {
    ((losing_total as u128 * fee_bps as u128) / BPS as u128) as u64
}

/// What one winning position receives: its stake back plus its share of the losing pool after the fee.
/// `payout = stake + floor(stake * (losing_total - fee) / winning_total)`. Never less than the stake.
/// Returns None if the inputs are impossible (stake bigger than the winning pool, or an empty winning pool).
pub fn payout(stake: u64, winning_total: u64, losing_total: u64, fee_bps: u16) -> Option<u64> {
    if winning_total == 0 || stake > winning_total {
        return None;
    }
    let net = losing_total.checked_sub(fee_of(losing_total, fee_bps))?;
    let share = (stake as u128).checked_mul(net as u128)? / winning_total as u128;
    stake.checked_add(u64::try_from(share).ok()?)
}

/// Implied decimal odds shown in the app for an outcome: total pool after fee divided by that outcome's pool.
/// In millionths (2_500_000 = 2.5x). None when nobody backed the outcome yet.
pub fn odds_micro(outcome_total: u64, pool_total: u64, fee_bps: u16) -> Option<u64> {
    if outcome_total == 0 || outcome_total > pool_total {
        return None;
    }
    let losing = pool_total - outcome_total;
    let gross = outcome_total as u128 + (losing - fee_of(losing, fee_bps)) as u128;
    Some((gross * 1_000_000 / outcome_total as u128) as u64)
}

/// Relative change from `start` to `end` in units of 1e-12 (so 1% = 10_000_000_000). Prices of one feed share an
/// exponent, so the exponent cancels out. None for a non-positive start price.
pub fn change_e12(start: i64, end: i64) -> Option<i128> {
    if start <= 0 {
        return None;
    }
    Some((end as i128 - start as i128).checked_mul(1_000_000_000_000)? / start as i128)
}

/// Winner of a price battle: the outcome with the largest relative change. None on a tie for first (the market is
/// voided) or on an invalid start price.
pub fn battle_winner(starts: &[i64], ends: &[i64]) -> Option<u8> {
    if starts.len() != ends.len() || starts.len() < 2 {
        return None;
    }
    let mut best: Option<(usize, i128)> = None;
    let mut tie = false;
    for (i, (s, e)) in starts.iter().zip(ends).enumerate() {
        let c = change_e12(*s, *e)?;
        match best {
            None => best = Some((i, c)),
            Some((_, b)) if c > b => {
                best = Some((i, c));
                tie = false;
            }
            Some((_, b)) if c == b => tie = true,
            _ => {}
        }
    }
    if tie {
        None
    } else {
        best.map(|(i, _)| i as u8)
    }
}

/// Price target: outcome 0 (YES) when the price is at or above the target, else outcome 1 (NO). Both prices are
/// brought to the smaller (more precise) exponent before comparing. None when the exponents are too far apart.
pub fn target_winner(price: i64, price_expo: i32, target: i64, target_expo: i32) -> Option<u8> {
    let (p, t) = same_scale(price, price_expo, target, target_expo)?;
    Some(if p >= t { 0 } else { 1 })
}

fn same_scale(a: i64, a_expo: i32, b: i64, b_expo: i32) -> Option<(i128, i128)> {
    let diff = (a_expo - b_expo).unsigned_abs();
    if diff > 18 {
        return None;
    }
    let f = 10i128.pow(diff);
    if a_expo > b_expo {
        Some(((a as i128).checked_mul(f)?, b as i128))
    } else {
        Some((a as i128, (b as i128).checked_mul(f)?))
    }
}

/// Confidence check: the oracle's confidence interval must be within `max_conf_bps` of the price.
pub fn confident(price: i64, conf: u64, max_conf_bps: u16) -> bool {
    price > 0 && (conf as u128) * BPS as u128 <= (price as u128) * max_conf_bps as u128
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn winners_never_get_less_than_their_stake() {
        assert_eq!(payout(100, 100, 0, 500), Some(100));
        assert_eq!(payout(100, 300, 900, 0), Some(400));
        // 5% of 900 = 45 fee; 855 shared over 300 → 100 stake gets 285.
        assert_eq!(payout(100, 300, 900, 500), Some(385));
        assert_eq!(fee_of(900, 500), 45);
    }

    #[test]
    fn impossible_inputs_are_refused() {
        assert_eq!(payout(1, 0, 10, 0), None);
        assert_eq!(payout(11, 10, 10, 0), None);
    }

    #[test]
    fn total_paid_never_exceeds_the_vault() {
        // Many uneven stakes: the sum of payouts plus the fee must fit in the pool (rounding only leaves dust).
        let winners: Vec<u64> = (1..=97).map(|i| i * 1_234_567 % 9_999_991 + 1).collect();
        let w: u64 = winners.iter().sum();
        for &losing in &[0u64, 1, 7, 1_000_003, 987_654_321_987] {
            for &fee in &[0u16, 1, 250, 500] {
                let paid: u64 = winners.iter().map(|s| payout(*s, w, losing, fee).unwrap()).sum();
                let total = w + losing;
                assert!(paid + fee_of(losing, fee) <= total, "losing {losing} fee {fee}");
                // Dust is below one unit per winner.
                assert!(total - paid - fee_of(losing, fee) < winners.len() as u64 + 1);
            }
        }
    }

    #[test]
    fn huge_values_do_not_overflow() {
        let max = u64::MAX / 4;
        assert!(payout(max, max, max, 500).is_some());
    }

    #[test]
    fn odds() {
        assert_eq!(odds_micro(100, 400, 0), Some(4_000_000));
        assert_eq!(odds_micro(0, 400, 0), None);
    }

    #[test]
    fn battle() {
        // BONK +10%, WIF +5%
        assert_eq!(battle_winner(&[100, 200], &[110, 210]), Some(0));
        assert_eq!(battle_winner(&[100, 200], &[90, 190]), Some(1));
        assert_eq!(battle_winner(&[100, 200], &[110, 220]), None); // tie
        assert_eq!(battle_winner(&[0, 200], &[1, 210]), None);
        assert_eq!(battle_winner(&[100, 200, 50], &[101, 201, 60]), Some(2));
    }

    #[test]
    fn target() {
        // 250.00 target (expo -2), price 250.5 (expo -8)
        assert_eq!(target_winner(25_050_000_000, -8, 25_000, -2), Some(0));
        assert_eq!(target_winner(24_999_999_999, -8, 25_000, -2), Some(1));
        assert_eq!(target_winner(25_000_000_000, -8, 25_000, -2), Some(0));
        assert_eq!(target_winner(1, -30, 1, 0), None);
    }

    #[test]
    fn confidence() {
        assert!(confident(10_000, 100, 100)); // 1%
        assert!(!confident(10_000, 101, 100));
        assert!(!confident(0, 0, 100));
    }
}
