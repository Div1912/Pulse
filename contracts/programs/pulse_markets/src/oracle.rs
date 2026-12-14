//! Reads a Pyth `PriceUpdateV2` account (posted by the Pyth Solana Receiver) without depending on the Pyth SDK, so the
//! program does not pin a second Anchor version. Layout (Borsh, after the 8-byte Anchor discriminator):
//! write_authority: Pubkey, verification_level: enum { Partial { num_signatures: u8 }, Full },
//! price_message: { feed_id: [u8; 32], price: i64, conf: u64, exponent: i32, publish_time: i64,
//! prev_publish_time: i64, ema_price: i64, ema_conf: u64 }, posted_slot: u64.

use anchor_lang::prelude::*;

/// Pyth Solana Receiver program (owner of PriceUpdateV2 accounts) on mainnet and devnet.
pub const PYTH_RECEIVER: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
/// sha256("account:PriceUpdateV2")[..8]
pub const PRICE_UPDATE_DISCRIMINATOR: [u8; 8] = [34, 241, 35, 99, 157, 126, 244, 205];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PythPrice {
    pub feed_id: [u8; 32],
    pub price: i64,
    pub conf: u64,
    pub exponent: i32,
    pub publish_time: i64,
}

#[derive(Debug, PartialEq, Eq)]
pub enum OracleError {
    BadOwner,
    BadData,
    NotFullyVerified,
}

/// Parses the account bytes. Only fully verified updates are accepted (all Wormhole guardian signatures checked).
pub fn parse_price_update(data: &[u8]) -> core::result::Result<PythPrice, OracleError> {
    if data.len() < 8 + 32 + 1 || data[..8] != PRICE_UPDATE_DISCRIMINATOR {
        return Err(OracleError::BadData);
    }
    let mut at = 8 + 32;
    match data[at] {
        0 => return Err(OracleError::NotFullyVerified), // Partial { num_signatures }
        1 => at += 1,                                   // Full
        _ => return Err(OracleError::BadData),
    }
    let need = at + 32 + 8 + 8 + 4 + 8;
    if data.len() < need {
        return Err(OracleError::BadData);
    }
    let mut feed_id = [0u8; 32];
    feed_id.copy_from_slice(&data[at..at + 32]);
    at += 32;
    let i64_at = |i: usize| i64::from_le_bytes(data[i..i + 8].try_into().unwrap());
    let price = i64_at(at);
    let conf = u64::from_le_bytes(data[at + 8..at + 16].try_into().unwrap());
    let exponent = i32::from_le_bytes(data[at + 16..at + 20].try_into().unwrap());
    let publish_time = i64_at(at + 20);
    Ok(PythPrice { conf, exponent, feed_id, price, publish_time })
}

/// Reads and checks one price account: right owner, right feed, fully verified.
pub fn read_price(account: &AccountInfo, feed_id: &[u8; 32]) -> core::result::Result<PythPrice, OracleError> {
    if account.owner != &PYTH_RECEIVER {
        return Err(OracleError::BadOwner);
    }
    let data = account.try_borrow_data().map_err(|_| OracleError::BadData)?;
    let p = parse_price_update(&data)?;
    if &p.feed_id != feed_id {
        return Err(OracleError::BadData);
    }
    Ok(p)
}

#[cfg(test)]
pub fn encode_price_update(p: &PythPrice, full: bool) -> Vec<u8> {
    let mut v = PRICE_UPDATE_DISCRIMINATOR.to_vec();
    v.extend_from_slice(&[7u8; 32]);
    if full {
        v.push(1);
    } else {
        v.extend_from_slice(&[0, 13]);
    }
    v.extend_from_slice(&p.feed_id);
    v.extend_from_slice(&p.price.to_le_bytes());
    v.extend_from_slice(&p.conf.to_le_bytes());
    v.extend_from_slice(&p.exponent.to_le_bytes());
    v.extend_from_slice(&p.publish_time.to_le_bytes());
    v.extend_from_slice(&(p.publish_time - 1).to_le_bytes());
    v.extend_from_slice(&p.price.to_le_bytes());
    v.extend_from_slice(&p.conf.to_le_bytes());
    v.extend_from_slice(&42u64.to_le_bytes());
    v
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> PythPrice {
        PythPrice { conf: 12, exponent: -8, feed_id: [9; 32], price: 25_050_000_000, publish_time: 1_800_000_000 }
    }

    #[test]
    fn parses_a_full_update() {
        assert_eq!(parse_price_update(&encode_price_update(&sample(), true)), Ok(sample()));
    }

    #[test]
    fn refuses_partial_and_garbage() {
        assert_eq!(parse_price_update(&encode_price_update(&sample(), false)), Err(OracleError::NotFullyVerified));
        assert_eq!(parse_price_update(&[0u8; 200]), Err(OracleError::BadData));
        let mut short = encode_price_update(&sample(), true);
        short.truncate(60);
        assert_eq!(parse_price_update(&short), Err(OracleError::BadData));
    }

    #[test]
    fn discriminator_matches_anchor() {
        use sha2::{Digest, Sha256};
        assert_eq!(&Sha256::digest(b"account:PriceUpdateV2")[..8], &PRICE_UPDATE_DISCRIMINATOR);
    }
}
