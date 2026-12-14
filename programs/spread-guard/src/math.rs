//! Pure, checked fixed-point checks on executed fills. No floats, no mark prices.

use crate::error::GuardError;
use crate::intent::RATIO_SCALE;

/// What one leg actually executed, read from Phoenix's matching-engine return data.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct LegFill {
    /// Executed base lots (always positive when filled).
    pub base_lots: u64,
    /// Executed quote lots paid (buy) or received (sell).
    pub quote_lots: u64,
}

/// Static market facts the price math needs, read from the orderbook header.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MarketUnits {
    /// One base unit (1 SOL, 1 ETH) is 10^base_lot_decimals base lots. May be negative.
    pub base_lot_decimals: i8,
    /// Quote lots per base lot per tick.
    pub tick_size: u64,
}

/// Turn a matching-engine response into a fill for the side that was taken. A buy pays quote in and gets base out;
/// a sell puts base in and gets quote out. Anything left resting or any value on the wrong side is rejected.
pub fn fill_from_response(
    is_bid: bool,
    quote_in: u64,
    base_in: u64,
    quote_out: u64,
    base_out: u64,
    quote_posted: u64,
    base_posted: u64,
) -> Result<LegFill, GuardError> {
    if quote_posted != 0 || base_posted != 0 {
        return Err(GuardError::RestingOrder);
    }
    let (base, quote, wrong_side) = if is_bid {
        (base_out, quote_in, base_in | quote_out)
    } else {
        (base_in, quote_out, base_out | quote_in)
    };
    if wrong_side != 0 {
        return Err(GuardError::MissingFill);
    }
    if base == 0 || quote == 0 {
        return Err(GuardError::MissingFill);
    }
    Ok(LegFill {
        base_lots: base,
        quote_lots: quote,
    })
}

/// Exact-lot rule: a pair is only a pair if both legs filled exactly what the wallet approved.
pub fn require_exact(fill: &LegFill, approved_lots: u64) -> Result<(), GuardError> {
    if fill.base_lots != approved_lots {
        return Err(GuardError::PartialFill);
    }
    Ok(())
}

/// Per-leg adverse price bound on the average execution price. Buying: avg <= limit. Selling: avg >= limit.
/// avg = quote / base (quote lots per base lot); limit = limit_ticks * tick_size (same unit).
pub fn check_leg_price(fill: &LegFill, is_bid: bool, limit_ticks: u64, units: &MarketUnits) -> Result<(), GuardError> {
    let limit_quote_per_lot = (limit_ticks as u128)
        .checked_mul(units.tick_size as u128)
        .ok_or(GuardError::MathOverflow)?;
    let bound = limit_quote_per_lot
        .checked_mul(fill.base_lots as u128)
        .ok_or(GuardError::MathOverflow)?;
    let paid = fill.quote_lots as u128;
    let ok = if is_bid { paid <= bound } else { paid >= bound };
    if ok {
        Ok(())
    } else {
        Err(GuardError::LegPriceOutOfBound)
    }
}

fn pow10(exp: u32) -> Result<u128, GuardError> {
    if exp > 30 {
        return Err(GuardError::MathOverflow);
    }
    Ok(10u128.pow(exp))
}

/// Compare the executed price ratio pA/pB with a nine-decimal bound, by cross-multiplication.
///
/// pX in quote lots per base *unit* = Qx * 10^dx / qx. So pA/pB = (QA * 10^dA * qB) / (QB * 10^dB * qA).
/// Returns the ordering of pA/pB against bound_e9 / 1e9.
pub fn compare_ratio(
    a: &LegFill,
    a_units: &MarketUnits,
    b: &LegFill,
    b_units: &MarketUnits,
    bound_e9: u64,
) -> Result<core::cmp::Ordering, GuardError> {
    let ovf = GuardError::MathOverflow;
    if a.base_lots == 0 || b.base_lots == 0 || a.quote_lots == 0 || b.quote_lots == 0 {
        return Err(GuardError::MissingFill);
    }
    // left = QA * qB * 1e9 ; right = bound * QB * qA ; then move 10^(dA - dB) to the side it belongs to.
    let mut left = (a.quote_lots as u128)
        .checked_mul(b.base_lots as u128)
        .and_then(|v| v.checked_mul(RATIO_SCALE))
        .ok_or(ovf)?;
    let mut right = (bound_e9 as u128)
        .checked_mul(b.quote_lots as u128)
        .and_then(|v| v.checked_mul(a.base_lots as u128))
        .ok_or(ovf)?;
    let exp = a_units.base_lot_decimals as i32 - b_units.base_lot_decimals as i32;
    if exp >= 0 {
        left = left.checked_mul(pow10(exp as u32)?).ok_or(ovf)?;
    } else {
        right = right.checked_mul(pow10((-exp) as u32)?).ok_or(ovf)?;
    }
    Ok(left.cmp(&right))
}

/// Open needs pA/pB <= max; close needs pA/pB >= min.
pub fn check_spread(
    is_open: bool,
    a: &LegFill,
    a_units: &MarketUnits,
    b: &LegFill,
    b_units: &MarketUnits,
    bound_e9: u64,
) -> Result<(), GuardError> {
    use core::cmp::Ordering::*;
    let ord = compare_ratio(a, a_units, b, b_units, bound_e9)?;
    let ok = if is_open { ord != Greater } else { ord != Less };
    if ok { Ok(()) } else { Err(GuardError::SpreadOutOfBound) }
}

/// Entry dollar-neutrality: |QA - QB| <= cap, both in quote lots (the same quote asset on every market).
pub fn check_residual(a: &LegFill, b: &LegFill, cap_quote_lots: u64) -> Result<(), GuardError> {
    if a.quote_lots.abs_diff(b.quote_lots) > cap_quote_lots {
        return Err(GuardError::ResidualOutOfBound);
    }
    Ok(())
}

/// Ratio pA/pB as nine-decimal fixed point, for receipts and logs only (never used for a decision).
pub fn ratio_e9(a: &LegFill, a_units: &MarketUnits, b: &LegFill, b_units: &MarketUnits) -> Option<u128> {
    let mut num = (a.quote_lots as u128)
        .checked_mul(b.base_lots as u128)?
        .checked_mul(RATIO_SCALE)?;
    let mut den = (b.quote_lots as u128).checked_mul(a.base_lots as u128)?;
    let exp = a_units.base_lot_decimals as i32 - b_units.base_lot_decimals as i32;
    if exp >= 0 {
        num = num.checked_mul(10u128.checked_pow(exp as u32)?)?;
    } else {
        den = den.checked_mul(10u128.checked_pow((-exp) as u32)?)?;
    }
    if den == 0 { None } else { Some(num / den) }
}

#[cfg(test)]
mod tests {
    use super::*;

    // SOL: 2 base-lot decimals (1 SOL = 100 lots). ETH: 3 decimals (1 ETH = 1000 lots). Quote lot = $0.000001.
    const SOL: MarketUnits = MarketUnits {
        base_lot_decimals: 2,
        tick_size: 10,
    };
    const ETH: MarketUnits = MarketUnits {
        base_lot_decimals: 3,
        tick_size: 100,
    };

    /// $150 SOL: 1 lot = 0.01 SOL = $1.5 = 1_500_000 quote lots.
    fn sol(lots: u64, usd: f64) -> LegFill {
        LegFill {
            base_lots: lots,
            quote_lots: (lots as f64 * usd / 100.0 * 1e6).round() as u64,
        }
    }
    /// ETH: 1 lot = 0.001 ETH.
    fn eth(lots: u64, usd: f64) -> LegFill {
        LegFill {
            base_lots: lots,
            quote_lots: (lots as f64 * usd / 1000.0 * 1e6).round() as u64,
        }
    }

    #[test]
    fn response_sides() {
        assert_eq!(
            fill_from_response(true, 300, 0, 0, 2, 0, 0),
            Ok(LegFill {
                base_lots: 2,
                quote_lots: 300
            })
        );
        assert_eq!(
            fill_from_response(false, 0, 2, 290, 0, 0, 0),
            Ok(LegFill {
                base_lots: 2,
                quote_lots: 290
            })
        );
        assert_eq!(fill_from_response(true, 0, 0, 0, 0, 0, 0), Err(GuardError::MissingFill));
        assert_eq!(
            fill_from_response(true, 300, 0, 0, 2, 0, 1),
            Err(GuardError::RestingOrder)
        );
        assert_eq!(
            fill_from_response(true, 300, 1, 0, 2, 0, 0),
            Err(GuardError::MissingFill)
        );
        assert_eq!(
            fill_from_response(false, 1, 2, 290, 0, 0, 0),
            Err(GuardError::MissingFill)
        );
    }

    #[test]
    fn exact_lots() {
        assert_eq!(
            require_exact(
                &LegFill {
                    base_lots: 5,
                    quote_lots: 1
                },
                5
            ),
            Ok(())
        );
        assert_eq!(
            require_exact(
                &LegFill {
                    base_lots: 4,
                    quote_lots: 1
                },
                5
            ),
            Err(GuardError::PartialFill)
        );
    }

    #[test]
    fn leg_price_bound() {
        // Bought 10 lots for 15_000_000 quote lots: 1_500_000 per lot. Limit 150_000 ticks * 10 = 1_500_000 per lot.
        let f = LegFill {
            base_lots: 10,
            quote_lots: 15_000_000,
        };
        assert_eq!(check_leg_price(&f, true, 150_000, &SOL), Ok(()));
        assert_eq!(
            check_leg_price(&f, true, 149_999, &SOL),
            Err(GuardError::LegPriceOutOfBound)
        );
        // Selling: received must be at least the floor.
        assert_eq!(check_leg_price(&f, false, 150_000, &SOL), Ok(()));
        assert_eq!(
            check_leg_price(&f, false, 150_001, &SOL),
            Err(GuardError::LegPriceOutOfBound)
        );
    }

    #[test]
    fn ratio_normalises_decimals() {
        // SOL $150, ETH $3000 -> pA/pB = 0.05.
        let a = sol(200, 150.0);
        let b = eth(10, 3000.0);
        assert_eq!(ratio_e9(&a, &SOL, &b, &ETH), Some(50_000_000));
        assert_eq!(
            compare_ratio(&a, &SOL, &b, &ETH, 50_000_000),
            Ok(core::cmp::Ordering::Equal)
        );
        assert_eq!(check_spread(true, &a, &SOL, &b, &ETH, 50_000_000), Ok(()));
        assert_eq!(
            check_spread(true, &a, &SOL, &b, &ETH, 49_999_999),
            Err(GuardError::SpreadOutOfBound)
        );
        assert_eq!(check_spread(false, &a, &SOL, &b, &ETH, 50_000_000), Ok(()));
        assert_eq!(
            check_spread(false, &a, &SOL, &b, &ETH, 50_000_001),
            Err(GuardError::SpreadOutOfBound)
        );
        // Same check with the legs' decimals the other way round (negative exponent path).
        assert_eq!(ratio_e9(&b, &ETH, &a, &SOL), Some(20_000_000_000));
        assert_eq!(check_spread(true, &b, &ETH, &a, &SOL, 20_000_000_000), Ok(()));
        assert_eq!(
            check_spread(true, &b, &ETH, &a, &SOL, 19_999_999_999),
            Err(GuardError::SpreadOutOfBound)
        );
    }

    #[test]
    fn negative_decimals() {
        let big = MarketUnits {
            base_lot_decimals: -2,
            tick_size: 1,
        }; // 1 lot = 100 units
        let a = LegFill {
            base_lots: 1,
            quote_lots: 200,
        }; // 2 quote lots per unit
        let b = LegFill {
            base_lots: 1,
            quote_lots: 1,
        }; // with SOL decimals: 100 quote lots per unit
        assert_eq!(ratio_e9(&a, &big, &b, &SOL), Some(20_000_000)); // 2 / 100
        assert_eq!(
            compare_ratio(&a, &big, &b, &SOL, 20_000_000),
            Ok(core::cmp::Ordering::Equal)
        );
    }

    #[test]
    fn residual_cap() {
        let a = LegFill {
            base_lots: 1,
            quote_lots: 1_000_000,
        };
        let b = LegFill {
            base_lots: 1,
            quote_lots: 1_009_000,
        };
        assert_eq!(check_residual(&a, &b, 9_000), Ok(()));
        assert_eq!(check_residual(&a, &b, 8_999), Err(GuardError::ResidualOutOfBound));
        assert_eq!(check_residual(&b, &a, 9_000), Ok(()));
    }

    #[test]
    fn overflow_is_an_error_not_a_wrap() {
        let a = LegFill {
            base_lots: u64::MAX,
            quote_lots: u64::MAX,
        };
        assert_eq!(
            compare_ratio(&a, &SOL, &a, &SOL, u64::MAX),
            Err(GuardError::MathOverflow)
        );
        let huge = MarketUnits {
            base_lot_decimals: 127,
            tick_size: 1,
        };
        let one = LegFill {
            base_lots: 1,
            quote_lots: 1,
        };
        assert_eq!(compare_ratio(&one, &huge, &one, &SOL, 1), Err(GuardError::MathOverflow));
    }
}
