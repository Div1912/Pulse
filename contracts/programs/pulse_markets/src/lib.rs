//! Pulse Exclusive markets: parimutuel pools on Solana.
//!
//! People stake the stake mint (USDC) on one outcome. When the market settles, every winning position gets its stake
//! back plus a share of the losing pool; Pulse's fee comes only out of the losing pool. Price battles and price
//! targets settle from Pyth; manual markets settle through the resolver and a dispute window. A market nobody won, a
//! tie, a dispute the admin voids, or a market not settled by its deadline is voided: everyone is refunded in full.

use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

pub mod math;
pub mod oracle;
pub mod state;

use state::*;

declare_id!("8jRXSkudijqt99sZXUPJVgjckoW7RniYMEjqxjq9vhw7");

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct ConfigParams {
    pub resolver: Pubkey,
    pub treasury: Pubkey,
    pub fee_bps: u16,
    pub min_stake: u64,
    pub max_stake: u64,
    pub max_staleness_secs: i64,
    pub max_conf_bps: u16,
    pub dispute_secs: i64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct MarketParams {
    pub kind: MarketKind,
    pub outcomes: u8,
    pub meta_hash: [u8; 32],
    pub feeds: [[u8; 32]; MAX_OUTCOMES],
    pub target_price: i64,
    pub target_expo: i32,
    pub lock_ts: i64,
    pub start_ts: i64,
    pub end_ts: i64,
    pub resolve_deadline: i64,
}

fn check_config(p: &ConfigParams) -> Result<()> {
    require!(p.fee_bps <= math::MAX_FEE_BPS, PulseError::FeeTooHigh);
    require!(p.min_stake > 0 && p.min_stake <= p.max_stake, PulseError::BadStake);
    require!(p.max_staleness_secs > 0 && p.dispute_secs > 0 && p.max_conf_bps > 0, PulseError::BadTimes);
    Ok(())
}

fn apply_config(c: &mut Config, p: &ConfigParams) {
    c.resolver = p.resolver;
    c.treasury = p.treasury;
    c.fee_bps = p.fee_bps;
    c.min_stake = p.min_stake;
    c.max_stake = p.max_stake;
    c.max_staleness_secs = p.max_staleness_secs;
    c.max_conf_bps = p.max_conf_bps;
    c.dispute_secs = p.dispute_secs;
}

/// Checks market times and outcomes. Pure, so it is unit-tested below.
pub fn check_market(p: &MarketParams, now: i64) -> Result<()> {
    require!((2..=MAX_OUTCOMES as u8).contains(&p.outcomes), PulseError::BadOutcomes);
    require!(
        now < p.lock_ts && p.lock_ts <= p.start_ts && p.start_ts < p.end_ts && p.end_ts < p.resolve_deadline,
        PulseError::BadTimes
    );
    match p.kind {
        MarketKind::PriceBattle => {
            let n = p.outcomes as usize;
            require!(p.feeds[..n].iter().all(|f| *f != [0u8; 32]), PulseError::MissingFeeds);
        }
        MarketKind::PriceTarget => {
            require!(p.outcomes == 2, PulseError::BadOutcomes);
            require!(p.feeds[0] != [0u8; 32] && p.target_price > 0, PulseError::MissingFeeds);
        }
        MarketKind::Manual => {}
    }
    Ok(())
}

/// Reads one Pyth price meant for moment `at`: fresh around it, not from the future, and confident.
fn price_at(account: &AccountInfo, feed: &[u8; 32], at: i64, now: i64, config: &Config) -> Result<oracle::PythPrice> {
    let p = oracle::read_price(account, feed).map_err(|_| error!(PulseError::BadOracle))?;
    require!(
        p.publish_time >= at - config.max_staleness_secs
            && p.publish_time <= at + config.max_staleness_secs
            && p.publish_time <= now,
        PulseError::StalePrice
    );
    require!(math::confident(p.price, p.conf, config.max_conf_bps), PulseError::LowConfidence);
    Ok(p)
}

/// Resolves to `winner`, or voids when nobody backed the winner (nobody to pay).
fn settle(market: &mut Market, winner: Option<u8>) {
    match winner {
        Some(w) if market.totals[w as usize] > 0 => {
            market.winner = w;
            market.status = MarketStatus::Resolved;
        }
        _ => market.status = MarketStatus::Voided,
    }
}

fn pay_from_vault<'info>(
    market: &Account<'info, Market>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    to: &InterfaceAccount<'info, TokenAccount>,
    token_program: &Interface<'info, TokenInterface>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let id = market.id.to_le_bytes();
    let seeds: &[&[u8]] = &[b"market", &id, &[market.bump]];
    token_interface::transfer_checked(
        CpiContext::new_with_signer(
            token_program.key(),
            TransferChecked {
                authority: market.to_account_info(),
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        mint.decimals,
    )
}

#[program]
pub mod pulse_markets {
    use super::*;

    pub fn init_config(ctx: Context<InitConfig>, params: ConfigParams) -> Result<()> {
        check_config(&params)?;
        let c = &mut ctx.accounts.config;
        c.admin = ctx.accounts.admin.key();
        c.stake_mint = ctx.accounts.stake_mint.key();
        c.paused = false;
        c.next_market_id = 0;
        c.bump = ctx.bumps.config;
        apply_config(c, &params);
        Ok(())
    }

    pub fn set_config(ctx: Context<AdminOnly>, params: ConfigParams) -> Result<()> {
        check_config(&params)?;
        apply_config(&mut ctx.accounts.config, &params);
        Ok(())
    }

    pub fn set_paused(ctx: Context<AdminOnly>, paused: bool) -> Result<()> {
        ctx.accounts.config.paused = paused;
        Ok(())
    }

    pub fn set_admin(ctx: Context<AdminOnly>, admin: Pubkey) -> Result<()> {
        ctx.accounts.config.admin = admin;
        Ok(())
    }

    pub fn create_market(ctx: Context<CreateMarket>, params: MarketParams) -> Result<()> {
        let config = &mut ctx.accounts.config;
        require!(!config.paused, PulseError::Paused);
        let creator = ctx.accounts.creator.key();
        require!(creator == config.admin || creator == config.resolver, PulseError::Unauthorized);
        check_market(&params, Clock::get()?.unix_timestamp)?;

        let m = &mut ctx.accounts.market;
        m.id = config.next_market_id;
        m.creator = creator;
        m.kind = params.kind;
        m.outcomes = params.outcomes;
        m.meta_hash = params.meta_hash;
        m.feeds = params.feeds;
        m.target_price = params.target_price;
        m.target_expo = params.target_expo;
        m.start_prices = [0; MAX_OUTCOMES];
        m.start_expos = [0; MAX_OUTCOMES];
        m.snapshot_done = false;
        m.lock_ts = params.lock_ts;
        m.start_ts = params.start_ts;
        m.end_ts = params.end_ts;
        m.resolve_deadline = params.resolve_deadline;
        m.totals = [0; MAX_OUTCOMES];
        m.total = 0;
        m.status = MarketStatus::Open;
        m.winner = 0;
        m.fee_bps = config.fee_bps;
        m.fee_taken = false;
        m.proposed = None;
        m.dispute_end = 0;
        m.disputed = false;
        m.bump = ctx.bumps.market;
        m.vault_bump = ctx.bumps.vault;
        config.next_market_id = config.next_market_id.checked_add(1).ok_or(PulseError::Overflow)?;
        Ok(())
    }

    pub fn place_stake(ctx: Context<PlaceStake>, outcome: u8, amount: u64) -> Result<()> {
        let config = &ctx.accounts.config;
        let market = &mut ctx.accounts.market;
        require!(!config.paused, PulseError::Paused);
        require!(market.status == MarketStatus::Open, PulseError::NotOpen);
        require!(Clock::get()?.unix_timestamp < market.lock_ts, PulseError::StakingClosed);
        require!(outcome < market.outcomes, PulseError::BadOutcome);

        let position = &mut ctx.accounts.position;
        if position.owner == Pubkey::default() {
            position.market = market.key();
            position.owner = ctx.accounts.user.key();
            position.outcome = outcome;
            position.amount = 0;
            position.settled = false;
            position.bump = ctx.bumps.position;
        }
        let new_amount = position.amount.checked_add(amount).ok_or(PulseError::Overflow)?;
        require!(amount > 0 && new_amount >= config.min_stake && new_amount <= config.max_stake, PulseError::BadStake);

        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    authority: ctx.accounts.user.to_account_info(),
                    from: ctx.accounts.user_token.to_account_info(),
                    mint: ctx.accounts.stake_mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.stake_mint.decimals,
        )?;

        position.amount = new_amount;
        let i = outcome as usize;
        market.totals[i] = market.totals[i].checked_add(amount).ok_or(PulseError::Overflow)?;
        market.total = market.total.checked_add(amount).ok_or(PulseError::Overflow)?;
        Ok(())
    }

    /// Records each feed's price at `start_ts`. Price update accounts go in `remaining_accounts`, in outcome order.
    pub fn snapshot_start<'info>(ctx: Context<'info, Crank<'info>>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Open, PulseError::NotOpen);
        require!(market.kind == MarketKind::PriceBattle, PulseError::NotManual);
        require!(!market.snapshot_done, PulseError::AlreadySnapshotted);
        require!(now >= market.start_ts, PulseError::TooEarly);
        require!(now < market.end_ts, PulseError::TooLate);
        let n = market.outcomes as usize;
        require!(ctx.remaining_accounts.len() == n, PulseError::WrongPriceAccounts);
        for i in 0..n {
            let p = price_at(&ctx.remaining_accounts[i], &market.feeds[i], market.start_ts, now, &ctx.accounts.config)?;
            market.start_prices[i] = p.price;
            market.start_expos[i] = p.exponent;
        }
        market.snapshot_done = true;
        Ok(())
    }

    /// Settles a price battle or price target from Pyth prices at `end_ts`. Ties and changed exponents void.
    pub fn resolve_oracle<'info>(ctx: Context<'info, Crank<'info>>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let config = &ctx.accounts.config;
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Open, PulseError::NotOpen);
        require!(now >= market.end_ts, PulseError::TooEarly);
        require!(now <= market.resolve_deadline, PulseError::TooLate);
        match market.kind {
            MarketKind::PriceBattle => {
                require!(market.snapshot_done, PulseError::NoSnapshot);
                let n = market.outcomes as usize;
                require!(ctx.remaining_accounts.len() == n, PulseError::WrongPriceAccounts);
                let mut ends = [0i64; MAX_OUTCOMES];
                let mut same_expo = true;
                for i in 0..n {
                    let p = price_at(&ctx.remaining_accounts[i], &market.feeds[i], market.end_ts, now, config)?;
                    ends[i] = p.price;
                    same_expo &= p.exponent == market.start_expos[i];
                }
                let winner = if same_expo { math::battle_winner(&market.start_prices[..n], &ends[..n]) } else { None };
                settle(market, winner);
            }
            MarketKind::PriceTarget => {
                require!(ctx.remaining_accounts.len() == 1, PulseError::WrongPriceAccounts);
                let p = price_at(&ctx.remaining_accounts[0], &market.feeds[0], market.end_ts, now, config)?;
                let winner = math::target_winner(p.price, p.exponent, market.target_price, market.target_expo);
                settle(market, winner);
            }
            MarketKind::Manual => return err!(PulseError::NotManual),
        }
        Ok(())
    }

    /// Resolver proposes the result of a manual market; the dispute window starts.
    pub fn propose_manual(ctx: Context<ResolverAct>, outcome: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let config = &ctx.accounts.config;
        let market = &mut ctx.accounts.market;
        require!(ctx.accounts.resolver.key() == config.resolver, PulseError::Unauthorized);
        require!(market.kind == MarketKind::Manual, PulseError::NotManual);
        require!(market.status == MarketStatus::Open, PulseError::NotOpen);
        require!(now >= market.end_ts, PulseError::TooEarly);
        require!(now < market.resolve_deadline, PulseError::TooLate);
        require!(outcome < market.outcomes, PulseError::BadOutcome);
        require!(!market.disputed, PulseError::Disputed);
        market.proposed = Some(outcome);
        market.dispute_end = now.checked_add(config.dispute_secs).ok_or(PulseError::Overflow)?;
        Ok(())
    }

    /// Anyone with a position in the market can dispute a proposed result while the window is open.
    pub fn dispute(ctx: Context<Dispute>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Open, PulseError::NotOpen);
        require!(market.proposed.is_some(), PulseError::NothingProposed);
        require!(Clock::get()?.unix_timestamp < market.dispute_end, PulseError::DisputeWindowClosed);
        market.disputed = true;
        Ok(())
    }

    /// After an undisputed window, anyone can make the proposed result final.
    pub fn finalize_manual(ctx: Context<Crank>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Open, PulseError::NotOpen);
        let proposed = market.proposed.ok_or(PulseError::NothingProposed)?;
        require!(!market.disputed, PulseError::Disputed);
        require!(Clock::get()?.unix_timestamp >= market.dispute_end, PulseError::DisputeWindowOpen);
        settle(market, Some(proposed));
        Ok(())
    }

    /// A disputed manual market is decided by the admin (multisig): an outcome, or None to void and refund.
    pub fn admin_decide(ctx: Context<AdminMarket>, outcome: Option<u8>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Open, PulseError::NotOpen);
        require!(market.kind == MarketKind::Manual && market.disputed, PulseError::Unauthorized);
        if let Some(o) = outcome {
            require!(o < market.outcomes, PulseError::BadOutcome);
        }
        settle(market, outcome);
        Ok(())
    }

    /// Anyone can void a market that was not settled by its deadline; everyone then gets a full refund.
    pub fn void_expired(ctx: Context<Crank>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Open, PulseError::NotOpen);
        require!(Clock::get()?.unix_timestamp > market.resolve_deadline, PulseError::TooEarly);
        market.status = MarketStatus::Voided;
        Ok(())
    }

    /// Pays a winning position: stake plus its share of the losing pool after the fee. Once.
    pub fn claim(ctx: Context<Settle>) -> Result<()> {
        let market = &ctx.accounts.market;
        let position = &mut ctx.accounts.position;
        require!(market.status == MarketStatus::Resolved, PulseError::NotResolved);
        require!(!position.settled, PulseError::AlreadySettled);
        require!(position.outcome == market.winner, PulseError::NotAWinner);
        let amount = math::payout(
            position.amount,
            market.totals[market.winner as usize],
            market.losing_total(),
            market.fee_bps,
        )
        .ok_or(PulseError::Overflow)?;
        position.settled = true;
        pay_from_vault(
            market,
            &ctx.accounts.vault,
            &ctx.accounts.stake_mint,
            &ctx.accounts.user_token,
            &ctx.accounts.token_program,
            amount,
        )
    }

    /// Returns the full stake of a position in a voided market. Once.
    pub fn refund(ctx: Context<Settle>) -> Result<()> {
        let market = &ctx.accounts.market;
        let position = &mut ctx.accounts.position;
        require!(market.status == MarketStatus::Voided, PulseError::NotVoided);
        require!(!position.settled, PulseError::AlreadySettled);
        position.settled = true;
        let amount = position.amount;
        pay_from_vault(
            market,
            &ctx.accounts.vault,
            &ctx.accounts.stake_mint,
            &ctx.accounts.user_token,
            &ctx.accounts.token_program,
            amount,
        )
    }

    /// Sends the market's fee (taken from the losing pool) to the treasury. Once, after the market is resolved.
    pub fn collect_fee(ctx: Context<CollectFee>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Resolved, PulseError::NotResolved);
        require!(!market.fee_taken, PulseError::AlreadySettled);
        market.fee_taken = true;
        let fee = math::fee_of(market.losing_total(), market.fee_bps);
        pay_from_vault(
            market,
            &ctx.accounts.vault,
            &ctx.accounts.stake_mint,
            &ctx.accounts.treasury,
            &ctx.accounts.token_program,
            fee,
        )
    }
}

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    pub stake_mint: InterfaceAccount<'info, Mint>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump, has_one = admin @ PulseError::Unauthorized)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = creator,
        space = 8 + Market::INIT_SPACE,
        seeds = [b"market", config.next_market_id.to_le_bytes().as_ref()],
        bump
    )]
    pub market: Account<'info, Market>,
    #[account(
        init,
        payer = creator,
        seeds = [b"vault", market.key().as_ref()],
        bump,
        token::mint = stake_mint,
        token::authority = market,
        token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(address = config.stake_mint @ PulseError::WrongMint)]
    pub stake_mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(outcome: u8)]
pub struct PlaceStake<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"market", market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(
        init_if_needed,
        payer = user,
        space = 8 + Position::INIT_SPACE,
        seeds = [b"position", market.key().as_ref(), user.key().as_ref(), &[outcome]],
        bump
    )]
    pub position: Account<'info, Position>,
    #[account(mut, seeds = [b"vault", market.key().as_ref()], bump = market.vault_bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = stake_mint, token::authority = user)]
    pub user_token: InterfaceAccount<'info, TokenAccount>,
    #[account(address = config.stake_mint @ PulseError::WrongMint)]
    pub stake_mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

/// Permissionless steps (price snapshots, oracle settlement, finalising, voiding expired markets).
#[derive(Accounts)]
pub struct Crank<'info> {
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"market", market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct ResolverAct<'info> {
    pub resolver: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"market", market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct Dispute<'info> {
    pub user: Signer<'info>,
    #[account(mut, seeds = [b"market", market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(
        seeds = [b"position", market.key().as_ref(), user.key().as_ref(), &[position.outcome]],
        bump = position.bump,
        constraint = position.amount > 0 @ PulseError::Unauthorized
    )]
    pub position: Account<'info, Position>,
}

#[derive(Accounts)]
pub struct AdminMarket<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = admin @ PulseError::Unauthorized)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"market", market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct Settle<'info> {
    pub user: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(seeds = [b"market", market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(
        mut,
        seeds = [b"position", market.key().as_ref(), user.key().as_ref(), &[position.outcome]],
        bump = position.bump,
        has_one = market,
        constraint = position.owner == user.key() @ PulseError::Unauthorized
    )]
    pub position: Account<'info, Position>,
    #[account(mut, seeds = [b"vault", market.key().as_ref()], bump = market.vault_bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = stake_mint, token::authority = user)]
    pub user_token: InterfaceAccount<'info, TokenAccount>,
    #[account(address = config.stake_mint @ PulseError::WrongMint)]
    pub stake_mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct CollectFee<'info> {
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"market", market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [b"vault", market.key().as_ref()], bump = market.vault_bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, address = config.treasury @ PulseError::Unauthorized, token::mint = stake_mint)]
    pub treasury: InterfaceAccount<'info, TokenAccount>,
    #[account(address = config.stake_mint @ PulseError::WrongMint)]
    pub stake_mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn params(kind: MarketKind) -> MarketParams {
        let mut feeds = [[0u8; 32]; MAX_OUTCOMES];
        feeds[0] = [1; 32];
        feeds[1] = [2; 32];
        MarketParams {
            end_ts: 300,
            feeds,
            kind,
            lock_ts: 100,
            meta_hash: [0; 32],
            outcomes: 2,
            resolve_deadline: 400,
            start_ts: 200,
            target_expo: -2,
            target_price: 25_000,
        }
    }

    #[test]
    fn market_times_must_be_in_order_and_ahead() {
        assert!(check_market(&params(MarketKind::PriceBattle), 50).is_ok());
        assert!(check_market(&params(MarketKind::PriceBattle), 100).is_err()); // lock already passed
        let mut p = params(MarketKind::Manual);
        p.start_ts = 50; // stake closes after start: someone could stake after seeing the move
        assert!(check_market(&p, 10).is_err());
        let mut p = params(MarketKind::Manual);
        p.resolve_deadline = 300;
        assert!(check_market(&p, 10).is_err());
    }

    #[test]
    fn outcomes_and_feeds_are_checked() {
        let mut p = params(MarketKind::PriceBattle);
        p.outcomes = 3; // third feed missing
        assert!(check_market(&p, 10).is_err());
        let mut p = params(MarketKind::PriceTarget);
        p.outcomes = 3;
        assert!(check_market(&p, 10).is_err());
        let mut p = params(MarketKind::Manual);
        p.outcomes = 9;
        assert!(check_market(&p, 10).is_err());
        p.outcomes = 1;
        assert!(check_market(&p, 10).is_err());
    }

    #[test]
    fn a_market_with_an_empty_winning_side_is_voided() {
        let mut m = Market {
            bump: 0,
            creator: Pubkey::default(),
            disputed: false,
            dispute_end: 0,
            end_ts: 0,
            fee_bps: 0,
            fee_taken: false,
            feeds: [[0; 32]; MAX_OUTCOMES],
            id: 0,
            kind: MarketKind::Manual,
            lock_ts: 0,
            meta_hash: [0; 32],
            outcomes: 2,
            proposed: None,
            resolve_deadline: 0,
            snapshot_done: false,
            start_expos: [0; MAX_OUTCOMES],
            start_prices: [0; MAX_OUTCOMES],
            start_ts: 0,
            status: MarketStatus::Open,
            target_expo: 0,
            target_price: 0,
            total: 10,
            totals: [10, 0, 0, 0, 0, 0, 0, 0],
            vault_bump: 0,
            winner: 0,
        };
        settle(&mut m, Some(1));
        assert_eq!(m.status, MarketStatus::Voided);
        m.status = MarketStatus::Open;
        settle(&mut m, Some(0));
        assert_eq!((m.status, m.winner), (MarketStatus::Resolved, 0));
        m.status = MarketStatus::Open;
        settle(&mut m, None);
        assert_eq!(m.status, MarketStatus::Voided);
    }
}
