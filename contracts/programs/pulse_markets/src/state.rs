use anchor_lang::prelude::*;

pub const MAX_OUTCOMES: usize = 8;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    /// May create markets and propose results for manual markets.
    pub resolver: Pubkey,
    /// Token account (stake mint) that receives fees.
    pub treasury: Pubkey,
    pub stake_mint: Pubkey,
    pub fee_bps: u16,
    pub paused: bool,
    pub min_stake: u64,
    pub max_stake: u64,
    /// How old an oracle price may be, relative to the moment it is meant for.
    pub max_staleness_secs: i64,
    /// Oracle confidence interval limit, in basis points of the price.
    pub max_conf_bps: u16,
    /// How long anyone holding a position may dispute a manual result.
    pub dispute_secs: i64,
    pub next_market_id: u64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum MarketKind {
    /// Outcomes are price feeds; the largest relative move wins.
    PriceBattle,
    /// Outcome 0 = YES (price ≥ target at end), 1 = NO.
    PriceTarget,
    /// Resolver proposes, dispute window, then final.
    Manual,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum MarketStatus {
    Open,
    Resolved,
    Voided,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub id: u64,
    pub creator: Pubkey,
    pub kind: MarketKind,
    pub outcomes: u8,
    /// Hash of the off-chain question and outcome labels, so the app can prove what was asked.
    pub meta_hash: [u8; 32],
    pub feeds: [[u8; 32]; MAX_OUTCOMES],
    pub target_price: i64,
    pub target_expo: i32,
    pub start_prices: [i64; MAX_OUTCOMES],
    pub start_expos: [i32; MAX_OUTCOMES],
    pub snapshot_done: bool,
    /// Staking closes here. Always at or before `start_ts`, so nobody stakes after seeing the move.
    pub lock_ts: i64,
    pub start_ts: i64,
    pub end_ts: i64,
    /// If the market is not resolved by now, anyone can void it and everyone gets a refund.
    pub resolve_deadline: i64,
    pub totals: [u64; MAX_OUTCOMES],
    pub total: u64,
    pub status: MarketStatus,
    pub winner: u8,
    pub fee_bps: u16,
    pub fee_taken: bool,
    pub proposed: Option<u8>,
    pub dispute_end: i64,
    pub disputed: bool,
    pub bump: u8,
    pub vault_bump: u8,
}

impl Market {
    pub fn losing_total(&self) -> u64 {
        self.total - self.totals[self.winner as usize]
    }
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub outcome: u8,
    pub amount: u64,
    pub settled: bool,
    pub bump: u8,
}

#[error_code]
pub enum PulseError {
    #[msg("Markets are paused")]
    Paused,
    #[msg("Fee is above the 5% cap")]
    FeeTooHigh,
    #[msg("Times must be lock <= start < end < resolve deadline, and lock in the future")]
    BadTimes,
    #[msg("A market needs 2 to 8 outcomes")]
    BadOutcomes,
    #[msg("This market kind needs a price feed per outcome")]
    MissingFeeds,
    #[msg("Not allowed")]
    Unauthorized,
    #[msg("Staking has closed for this market")]
    StakingClosed,
    #[msg("Stake is outside the allowed range")]
    BadStake,
    #[msg("No such outcome")]
    BadOutcome,
    #[msg("Wrong token")]
    WrongMint,
    #[msg("Too early")]
    TooEarly,
    #[msg("Too late")]
    TooLate,
    #[msg("The market is not open")]
    NotOpen,
    #[msg("Start prices were already recorded")]
    AlreadySnapshotted,
    #[msg("Start prices are missing")]
    NoSnapshot,
    #[msg("Price account is not a valid Pyth update for this feed")]
    BadOracle,
    #[msg("Price is too old or from the wrong time")]
    StalePrice,
    #[msg("Price confidence is too wide")]
    LowConfidence,
    #[msg("Wrong number of price accounts")]
    WrongPriceAccounts,
    #[msg("This is not a manual market")]
    NotManual,
    #[msg("No result has been proposed")]
    NothingProposed,
    #[msg("The dispute window is still open")]
    DisputeWindowOpen,
    #[msg("The dispute window has closed")]
    DisputeWindowClosed,
    #[msg("This market is under dispute")]
    Disputed,
    #[msg("This position did not win")]
    NotAWinner,
    #[msg("Already paid out")]
    AlreadySettled,
    #[msg("The market was not voided")]
    NotVoided,
    #[msg("The market is not resolved")]
    NotResolved,
    #[msg("Math overflow")]
    Overflow,
}
