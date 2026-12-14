//! execute_pair: PRE snapshot -> CPI leg A -> CPI leg B -> POST snapshot -> pair checks. Any error reverts both legs.

use phoenix_rise::ix;
use phoenix_rise::ix::return_data::decode_matching_engine_cpi_response;
use phoenix_rise::ix::types::{OrderFlags, SelfTradeBehavior, Side};
use phoenix_rise_accounts::active_trader_buffer::ActiveTraderBuffer;
use phoenix_rise_accounts::global_trader_index::GlobalTraderIndex;
use pinocchio::account_info::{AccountInfo, Ref};
use pinocchio::cpi::get_return_data;
use pinocchio::instruction::{Seed, Signer};
use pinocchio::program_error::ProgramError;
use pinocchio::pubkey::Pubkey;
use pinocchio::sysvars::Sysvar;
use pinocchio::sysvars::clock::Clock;
use pinocchio::sysvars::rent::Rent;
use pinocchio::{ProgramResult, msg};
use solana_pubkey::Pubkey as SolPubkey;

use crate::error::GuardError;
use crate::intent::{Operation, PairIntent};
use crate::math::{self, LegFill, MarketUnits};
use crate::state::{self, LegState};

/// Fixed accounts before the GTI and ATB arenas. Order is part of the instruction contract.
pub mod accounts {
    pub const WALLET: usize = 0;
    pub const RECEIPT: usize = 1;
    pub const SYSTEM_PROGRAM: usize = 2;
    pub const PHOENIX_PROGRAM: usize = 3;
    pub const LOG_AUTHORITY: usize = 4;
    pub const GLOBAL_CONFIG: usize = 5;
    pub const PERP_ASSET_MAP: usize = 6;
    pub const TRADER_A: usize = 7;
    pub const ORDERBOOK_A: usize = 8;
    pub const SPLINE_A: usize = 9;
    pub const TRADER_B: usize = 10;
    pub const ORDERBOOK_B: usize = 11;
    pub const SPLINE_B: usize = 12;
    pub const FIXED: usize = 13;
}

/// Receipt: proves this (wallet, nonce) intent was used. Closable by the wallet once the intent has expired.
pub const RECEIPT_MAGIC: [u8; 8] = *b"PSGRCPT1";
pub const RECEIPT_LEN: usize = 8 + 32 + 8 + 8 + 1 + 1;

const MAX_CPI_ACCOUNTS: usize = 16;

/// Pinned Phoenix Eternal program (mainnet id; the Sandbox loads the same deployed bytes at the same id).
pub const PHOENIX: SolPubkey = ix::constants::PROD_PHOENIX_PROGRAM_ID;

fn sol(key: &Pubkey) -> SolPubkey {
    SolPubkey::new_from_array(*key)
}

fn require(cond: bool, err: GuardError) -> Result<(), GuardError> {
    if cond { Ok(()) } else { Err(err) }
}

fn fail(err: GuardError) -> ProgramError {
    msg!(&format!("spread-guard: FAIL {} ({})", err.name(), err.code()));
    err.into()
}

struct Snapshot {
    a: LegState,
    b: LegState,
}

fn snapshot(
    accounts: &[AccountInfo],
    intent: &PairIntent,
    gti_accounts: &[AccountInfo],
    atb_accounts: &[AccountInfo],
) -> Result<Snapshot, GuardError> {
    let unreadable = |_| GuardError::UnreadableState;
    let gti_refs: Vec<Ref<[u8]>> = gti_accounts
        .iter()
        .map(|a| a.try_borrow_data())
        .collect::<Result<_, _>>()
        .map_err(unreadable)?;
    let atb_refs: Vec<Ref<[u8]>> = atb_accounts
        .iter()
        .map(|a| a.try_borrow_data())
        .collect::<Result<_, _>>()
        .map_err(unreadable)?;
    let gti = GlobalTraderIndex::try_from_account_buffers(gti_refs.iter().map(|r| &**r))
        .map_err(|_| GuardError::UnreadableState)?;
    let atb = ActiveTraderBuffer::try_from_account_buffers(atb_refs.iter().map(|r| &**r))
        .map_err(|_| GuardError::UnreadableState)?;
    let ta = &accounts[accounts::TRADER_A];
    let tb = &accounts[accounts::TRADER_B];
    let da = ta.try_borrow_data().map_err(unreadable)?;
    let db = tb.try_borrow_data().map_err(unreadable)?;
    let (a, _) = state::read_leg(ta.key(), &da, &gti, &atb, intent.asset_a)?;
    let (b, _) = state::read_leg(tb.key(), &db, &gti, &atb, intent.asset_b)?;
    Ok(Snapshot { a, b })
}

fn validate_accounts(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    intent: &PairIntent,
) -> Result<(MarketUnits, MarketUnits), GuardError> {
    use accounts::*;
    let phoenix = &PHOENIX;
    let expected = FIXED + intent.global_trader_index_count as usize + intent.active_trader_buffer_count as usize;
    require(accounts.len() == expected, GuardError::AccountCount)?;

    let wallet = &accounts[WALLET];
    require(wallet.is_signer(), GuardError::WalletMustSign)?;
    require(
        sol(accounts[SYSTEM_PROGRAM].key()) == SolPubkey::default(),
        GuardError::WrongSystemProgram,
    )?;
    require(
        sol(accounts[PHOENIX_PROGRAM].key()) == *phoenix,
        GuardError::WrongPhoenixProgram,
    )?;
    require(
        sol(accounts[LOG_AUTHORITY].key()) == ix::constants::PROD_PHOENIX_LOG_AUTHORITY,
        GuardError::WrongLogAuthority,
    )?;
    require(
        sol(accounts[GLOBAL_CONFIG].key()) == ix::constants::PROD_PHOENIX_GLOBAL_CONFIGURATION,
        GuardError::WrongGlobalConfig,
    )?;

    // Everything Phoenix-owned must really be Phoenix-owned (Phoenix re-checks layouts during the CPI too).
    let phoenix_owned = [
        PERP_ASSET_MAP,
        TRADER_A,
        ORDERBOOK_A,
        SPLINE_A,
        TRADER_B,
        ORDERBOOK_B,
        SPLINE_B,
    ];
    for i in phoenix_owned {
        require(sol(accounts[i].owner()) == *phoenix, GuardError::WrongAccountOwner)?;
    }

    // Trader accounts: the wallet's own isolated subaccounts, distinct, nothing aliased.
    let w = sol(wallet.key());
    require(
        sol(accounts[TRADER_A].key()) == state::trader_pda(phoenix, &w, intent.subaccount_a),
        GuardError::WrongTraderAccount,
    )?;
    require(
        sol(accounts[TRADER_B].key()) == state::trader_pda(phoenix, &w, intent.subaccount_b),
        GuardError::WrongTraderAccount,
    )?;
    require(
        accounts[ORDERBOOK_A].key() != accounts[ORDERBOOK_B].key(),
        GuardError::SameMarket,
    )?;

    // Markets: orderbook carries the approved asset id; spline is that orderbook's PDA.
    let ua = {
        let d = accounts[ORDERBOOK_A]
            .try_borrow_data()
            .map_err(|_| GuardError::UnreadableState)?;
        state::orderbook_units(&d, intent.asset_a)?
    };
    let ub = {
        let d = accounts[ORDERBOOK_B]
            .try_borrow_data()
            .map_err(|_| GuardError::UnreadableState)?;
        state::orderbook_units(&d, intent.asset_b)?
    };
    require(
        sol(accounts[SPLINE_A].key()) == state::spline_pda(phoenix, &sol(accounts[ORDERBOOK_A].key())),
        GuardError::WrongSpline,
    )?;
    require(
        sol(accounts[SPLINE_B].key()) == state::spline_pda(phoenix, &sol(accounts[ORDERBOOK_B].key())),
        GuardError::WrongSpline,
    )?;

    // Arena accounts: exact PDAs in index order.
    let gti_n = intent.global_trader_index_count as usize;
    for (i, acc) in accounts[FIXED..FIXED + gti_n].iter().enumerate() {
        require(
            sol(acc.key()) == state::gti_pda(phoenix, i as u16),
            GuardError::WrongArenaAccount,
        )?;
        require(sol(acc.owner()) == *phoenix, GuardError::WrongAccountOwner)?;
    }
    for (i, acc) in accounts[FIXED + gti_n..].iter().enumerate() {
        require(
            sol(acc.key()) == state::atb_pda(phoenix, i as u16),
            GuardError::WrongArenaAccount,
        )?;
        require(sol(acc.owner()) == *phoenix, GuardError::WrongAccountOwner)?;
    }

    // Receipt PDA for (wallet, nonce).
    let (receipt, _) = state::receipt_pda(&sol(program_id), &w, intent.nonce);
    require(sol(accounts[RECEIPT].key()) == receipt, GuardError::WrongReceipt)?;
    Ok((ua, ub))
}

fn write_receipt(program_id: &Pubkey, accounts: &[AccountInfo], intent: &PairIntent) -> ProgramResult {
    use accounts::*;
    let wallet = &accounts[WALLET];
    let receipt = &accounts[RECEIPT];
    if receipt.lamports() != 0 || !receipt.data_is_empty() {
        return Err(fail(GuardError::DuplicateIntent));
    }
    let (_, bump) = state::receipt_pda(&sol(program_id), &sol(wallet.key()), intent.nonce);
    let nonce = intent.nonce.to_le_bytes();
    let bump_seed = [bump];
    let seeds = [
        Seed::from(state::RECEIPT_SEED),
        Seed::from(wallet.key().as_ref()),
        Seed::from(&nonce),
        Seed::from(&bump_seed),
    ];
    let lamports = Rent::get()?.minimum_balance(RECEIPT_LEN);
    pinocchio_system::instructions::CreateAccount {
        from: wallet,
        lamports,
        owner: program_id,
        space: RECEIPT_LEN as u64,
        to: receipt,
    }
    .invoke_signed(&[Signer::from(&seeds)])?;
    let mut data = receipt.try_borrow_mut_data()?;
    data[..8].copy_from_slice(&RECEIPT_MAGIC);
    data[8..40].copy_from_slice(wallet.key());
    data[40..48].copy_from_slice(&nonce);
    data[48..56].copy_from_slice(&intent.expiry_slot.to_le_bytes());
    data[56] = intent.operation as u8;
    data[57] = bump;
    Ok(())
}

fn place_leg(
    accounts: &[AccountInfo],
    gti: &[AccountInfo],
    atb: &[AccountInfo],
    trader_account: usize,
    orderbook: usize,
    spline: usize,
    is_bid: bool,
    lots: u64,
    limit_ticks: u64,
    intent: &PairIntent,
    leg: u8,
) -> Result<LegFill, ProgramError> {
    use accounts::*;
    let order = ix::cpi::phoenix::PlaceMarketOrder {
        active_trader_buffer: atb,
        global_config: &accounts[GLOBAL_CONFIG],
        global_trader_index: gti,
        log_authority: &accounts[LOG_AUTHORITY],
        orderbook: &accounts[orderbook],
        perp_asset_map: &accounts[PERP_ASSET_MAP],
        phoenix_program: &accounts[PHOENIX_PROGRAM],
        spline_collection: &accounts[spline],
        trader: &accounts[WALLET],
        trader_account: &accounts[trader_account],
    };
    let mut scratch =
        ix::cpi::CpiScratch::<{ MAX_CPI_ACCOUNTS }, { ix::cpi::phoenix::PlaceMarketOrder::MAX_DATA_LEN }>::new(
            &accounts[PHOENIX_PROGRAM],
        );
    let reduce_only = intent.operation == Operation::Close;
    order.invoke(
        ix::cpi::phoenix::PlaceMarketOrderArgs {
            cancel_existing: false,
            client_order_id: ((intent.nonce as u128) << 8) | leg as u128,
            last_valid_slot: Some(intent.expiry_slot),
            match_limit: None,
            min_base_lots_to_fill: lots,
            min_quote_lots_to_fill: 0,
            num_base_lots: lots,
            num_quote_lots: None,
            order_flags: if reduce_only {
                OrderFlags::ReduceOnly
            } else {
                OrderFlags::None
            },
            price_in_ticks: Some(limit_ticks),
            self_trade_behavior: SelfTradeBehavior::Abort,
            side: if is_bid { Side::Bid } else { Side::Ask },
        },
        &mut scratch,
    )?;
    let data = get_return_data().ok_or_else(|| fail(GuardError::MissingFill))?;
    if sol(data.program_id()) != PHOENIX {
        return Err(fail(GuardError::MissingFill));
    }
    let r = decode_matching_engine_cpi_response(data.as_slice()).map_err(|_| fail(GuardError::MissingFill))?;
    msg!(&format!(
        "spread-guard: leg {} fill quote_in={} base_in={} quote_out={} base_out={} quote_posted={} base_posted={}",
        if leg == 0 { "A" } else { "B" },
        r.num_quote_lots_in,
        r.num_base_lots_in,
        r.num_quote_lots_out,
        r.num_base_lots_out,
        r.num_quote_lots_posted,
        r.num_base_lots_posted
    ));
    math::fill_from_response(
        is_bid,
        r.num_quote_lots_in,
        r.num_base_lots_in,
        r.num_quote_lots_out,
        r.num_base_lots_out,
        r.num_quote_lots_posted,
        r.num_base_lots_posted,
    )
    .map_err(fail)
}

pub fn execute_pair(program_id: &Pubkey, accounts: &[AccountInfo], intent: &PairIntent) -> ProgramResult {
    let slot = Clock::get()?.slot;
    intent.validate_static(slot).map_err(fail)?;
    let (ua, ub) = validate_accounts(program_id, accounts, intent).map_err(fail)?;
    let gti_n = intent.global_trader_index_count as usize;
    let gti = &accounts[accounts::FIXED..accounts::FIXED + gti_n];
    let atb = &accounts[accounts::FIXED + gti_n..];
    let (delta_a, delta_b) = intent.expected_deltas().map_err(fail)?;

    // PRE
    let pre = snapshot(accounts, intent, gti, atb).map_err(fail)?;
    require(
        pre.a.unrelated == 0 && pre.b.unrelated == 0,
        GuardError::UnrelatedPosition,
    )
    .map_err(fail)?;
    require(!pre.a.open_orders && !pre.b.open_orders, GuardError::RestingOrder).map_err(fail)?;
    match intent.operation {
        Operation::Open => {
            require(pre.a.base_lots == 0 && pre.b.base_lots == 0, GuardError::EntryNotFlat).map_err(fail)?
        }
        // Closing must name the exact lots that are open: +lots_a on A, -lots_b on B.
        Operation::Close => require(
            pre.a.base_lots == -delta_a && pre.b.base_lots == -delta_b,
            GuardError::CloseMismatch,
        )
        .map_err(fail)?,
    }
    msg!(&format!(
        "spread-guard: PRE a={} b={} op={:?} nonce={}",
        pre.a.base_lots, pre.b.base_lots, intent.operation, intent.nonce
    ));

    write_receipt(program_id, accounts, intent)?;

    // Two legs, typed CPIs only, fixed program id.
    let a_bid = intent.a_is_bid();
    let fill_a = place_leg(
        accounts,
        gti,
        atb,
        accounts::TRADER_A,
        accounts::ORDERBOOK_A,
        accounts::SPLINE_A,
        a_bid,
        intent.lots_a,
        intent.limit_ticks_a,
        intent,
        0,
    )?;
    let fill_b = place_leg(
        accounts,
        gti,
        atb,
        accounts::TRADER_B,
        accounts::ORDERBOOK_B,
        accounts::SPLINE_B,
        !a_bid,
        intent.lots_b,
        intent.limit_ticks_b,
        intent,
        1,
    )?;

    // POST
    let post = snapshot(accounts, intent, gti, atb).map_err(fail)?;
    msg!(&format!(
        "spread-guard: POST a={} b={}",
        post.a.base_lots, post.b.base_lots
    ));
    require(
        post.a.unrelated == 0 && post.b.unrelated == 0,
        GuardError::UnrelatedPosition,
    )
    .map_err(fail)?;
    require(!post.a.open_orders && !post.b.open_orders, GuardError::RestingOrder).map_err(fail)?;
    math::require_exact(&fill_a, intent.lots_a).map_err(fail)?;
    math::require_exact(&fill_b, intent.lots_b).map_err(fail)?;
    let moved_a = post
        .a
        .base_lots
        .checked_sub(pre.a.base_lots)
        .ok_or_else(|| fail(GuardError::MathOverflow))?;
    let moved_b = post
        .b
        .base_lots
        .checked_sub(pre.b.base_lots)
        .ok_or_else(|| fail(GuardError::MathOverflow))?;
    require(
        moved_a == delta_a && moved_b == delta_b,
        GuardError::PositionDeltaMismatch,
    )
    .map_err(fail)?;
    if intent.operation == Operation::Close {
        require(
            post.a.base_lots == 0 && post.b.base_lots == 0,
            GuardError::NotFlatAfterClose,
        )
        .map_err(fail)?;
    }

    math::check_leg_price(&fill_a, a_bid, intent.limit_ticks_a, &ua).map_err(fail)?;
    math::check_leg_price(&fill_b, !a_bid, intent.limit_ticks_b, &ub).map_err(fail)?;
    let is_open = intent.operation == Operation::Open;
    math::check_spread(is_open, &fill_a, &ua, &fill_b, &ub, intent.ratio_bound_e9).map_err(fail)?;
    if is_open {
        math::check_residual(&fill_a, &fill_b, intent.residual_cap_quote_lots).map_err(fail)?;
    }
    let ratio = math::ratio_e9(&fill_a, &ua, &fill_b, &ub).unwrap_or(0);
    msg!(&format!(
        "spread-guard: PASS op={:?} nonce={} a_lots={} a_quote={} b_lots={} b_quote={} ratio_e9={} bound_e9={}",
        intent.operation,
        intent.nonce,
        fill_a.base_lots,
        fill_a.quote_lots,
        fill_b.base_lots,
        fill_b.quote_lots,
        ratio,
        intent.ratio_bound_e9
    ));
    Ok(())
}

/// Return a used receipt's rent to its wallet once the intent can no longer execute (slot > expiry).
pub fn reclaim_receipt(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let [wallet, receipt] = accounts else {
        return Err(fail(GuardError::AccountCount));
    };
    if !wallet.is_signer() {
        return Err(fail(GuardError::WalletMustSign));
    }
    if receipt.owner() != program_id {
        return Err(fail(GuardError::WrongReceipt));
    }
    {
        let data = receipt.try_borrow_data()?;
        if data.len() != RECEIPT_LEN || data[..8] != RECEIPT_MAGIC || &data[8..40] != wallet.key().as_ref() {
            return Err(fail(GuardError::WrongReceipt));
        }
        let mut exp = [0u8; 8];
        exp.copy_from_slice(&data[48..56]);
        if Clock::get()?.slot <= u64::from_le_bytes(exp) {
            return Err(fail(GuardError::ReceiptNotExpired));
        }
    }
    let lamports = receipt.lamports();
    *wallet.try_borrow_mut_lamports()? += lamports;
    *receipt.try_borrow_mut_lamports()? = 0;
    receipt.close()
}
