//! Read-only views of the Phoenix accounts the Guard checks before and after the two CPIs.
//!
//! Hot traders (listed in the Global Trader Index) keep their live positions in the Active Trader Buffer; cold
//! traders keep them in the trader account. We read exactly one of the two copies, never both added together.

use phoenix_rise_accounts::active_trader_buffer::ActiveTraderBuffer;
use phoenix_rise_accounts::discriminants::PhoenixAccount;
use phoenix_rise_accounts::global_trader_index::GlobalTraderIndex;
use phoenix_rise_accounts::orderbook::OrderbookHeader;
use phoenix_rise_accounts::trader::Trader;
use solana_pubkey::Pubkey as SolPubkey;

use crate::error::GuardError;
use crate::math::MarketUnits;

/// One trader account's state for the pair's asset.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct LegState {
    /// Signed base lots on the pair's asset (+ long, - short).
    pub base_lots: i64,
    /// Resting orders on the pair's asset.
    pub open_orders: bool,
    /// Non-zero positions or resting orders on any other asset. An isolated pair account must have none.
    pub unrelated: u32,
}

/// Where the live copy came from, for receipts.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source {
    ActiveTraderBuffer,
    TraderAccount,
}

pub fn read_leg(
    trader_key: &[u8; 32],
    trader_data: &[u8],
    gti: &GlobalTraderIndex,
    atb: &ActiveTraderBuffer,
    asset: u32,
) -> Result<(LegState, Source), GuardError> {
    let key = SolPubkey::new_from_array(*trader_key);
    let mut state = LegState::default();
    if let Some(trader_id) = gti.index(&key) {
        for (id, pos) in atb.iter_positions(trader_id) {
            let lots = pos.position.base_lot_position.as_inner();
            if id.asset_id() == asset {
                state.base_lots = lots;
                state.open_orders = pos.has_open_orders();
            } else if lots != 0 || pos.has_open_orders() {
                state.unrelated += 1;
            }
        }
        return Ok((state, Source::ActiveTraderBuffer));
    }
    let trader = Trader::try_from_account_bytes(trader_data).map_err(|_| GuardError::UnreadableState)?;
    for (asset_id, pos) in trader.positions() {
        let lots = pos.base_lot_position().as_inner();
        if asset_id == asset as u64 {
            state.base_lots = lots;
        } else if lots != 0 {
            state.unrelated += 1;
        }
    }
    Ok((state, Source::TraderAccount))
}

const HEADER_LEN: usize = core::mem::size_of::<OrderbookHeader>();
const OFF_DECIMALS: usize = core::mem::offset_of!(OrderbookHeader, base_lots_decimals);
const OFF_ASSET: usize = core::mem::offset_of!(OrderbookHeader, asset_id);
const OFF_TICK: usize = core::mem::offset_of!(OrderbookHeader, tick_size_in_quote_lots_per_base_lot);

fn read_u64(data: &[u8], at: usize) -> u64 {
    let mut b = [0u8; 8];
    b.copy_from_slice(&data[at..at + 8]);
    u64::from_le_bytes(b)
}

fn read_u32(data: &[u8], at: usize) -> u32 {
    let mut b = [0u8; 4];
    b.copy_from_slice(&data[at..at + 4]);
    u32::from_le_bytes(b)
}

/// Check an orderbook's discriminant and asset id, and return its lot units. Owner is checked by the caller.
pub fn orderbook_units(data: &[u8], expected_asset: u32) -> Result<MarketUnits, GuardError> {
    if data.len() < HEADER_LEN {
        return Err(GuardError::WrongOrderbook);
    }
    if data[..8] != PhoenixAccount::Orderbook.discriminant() {
        return Err(GuardError::WrongOrderbook);
    }
    if read_u32(data, OFF_ASSET) != expected_asset {
        return Err(GuardError::WrongOrderbook);
    }
    let tick_size = read_u64(data, OFF_TICK);
    if tick_size == 0 {
        return Err(GuardError::WrongOrderbook);
    }
    Ok(MarketUnits {
        base_lot_decimals: data[OFF_DECIMALS] as i8,
        tick_size,
    })
}

const OFF_TAKER_FEES: usize = core::mem::offset_of!(OrderbookHeader, total_taker_quote_lot_fees);

/// Lifetime taker fees (quote lots) the market has collected. The change across one transaction is the taker fee
/// that transaction paid on this market. Used for receipts only; the Guard does not cap fees.
pub fn orderbook_taker_fees(data: &[u8]) -> Option<u64> {
    (data.len() >= HEADER_LEN && data[..8] == PhoenixAccount::Orderbook.discriminant())
        .then(|| read_u64(data, OFF_TAKER_FEES))
}

/// PDA helpers. `find_program_address` uses the syscall on-chain and curve math off-chain.
pub fn trader_pda(phoenix: &SolPubkey, wallet: &SolPubkey, subaccount: u8) -> SolPubkey {
    SolPubkey::find_program_address(&[b"trader", wallet.as_ref(), &[0u8, subaccount]], phoenix).0
}

pub fn spline_pda(phoenix: &SolPubkey, orderbook: &SolPubkey) -> SolPubkey {
    SolPubkey::find_program_address(&[b"spline", orderbook.as_ref()], phoenix).0
}

pub fn gti_pda(phoenix: &SolPubkey, index: u16) -> SolPubkey {
    SolPubkey::find_program_address(&[b"global_trader_index", &index.to_le_bytes()], phoenix).0
}

pub fn atb_pda(phoenix: &SolPubkey, index: u16) -> SolPubkey {
    SolPubkey::find_program_address(&[b"active_trader_buffer", &index.to_le_bytes()], phoenix).0
}

pub const RECEIPT_SEED: &[u8] = b"pair-intent";

pub fn receipt_pda(program: &SolPubkey, wallet: &SolPubkey, nonce: u64) -> (SolPubkey, u8) {
    SolPubkey::find_program_address(&[RECEIPT_SEED, wallet.as_ref(), &nonce.to_le_bytes()], program)
}
