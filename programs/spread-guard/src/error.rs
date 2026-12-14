//! Typed Guard errors. Every failure is a custom program error so the harness and app can show the exact reason.

use pinocchio::program_error::ProgramError;

/// Codes start at 6000 (the Anchor convention) so they never clash with Phoenix's own codes in mixed logs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum GuardError {
    // Intent
    UnsupportedVersion = 6000,
    UnknownOperation = 6001,
    IntentExpired = 6002,
    SameMarket = 6003,
    SameTraderAccount = 6004,
    ZeroLots = 6005,
    BadRatioBound = 6006,
    BadArenaCount = 6007,
    BadLimitPrice = 6008,
    // Accounts
    WalletMustSign = 6020,
    WrongPhoenixProgram = 6021,
    WrongLogAuthority = 6022,
    WrongGlobalConfig = 6023,
    WrongAccountOwner = 6024,
    WrongTraderAccount = 6025,
    WrongOrderbook = 6026,
    WrongSpline = 6027,
    WrongArenaAccount = 6028,
    WrongReceipt = 6029,
    WrongSystemProgram = 6030,
    AccountCount = 6031,
    DuplicateIntent = 6032,
    ReceiptNotExpired = 6033,
    // State
    UnreadableState = 6040,
    UnrelatedPosition = 6041,
    EntryNotFlat = 6042,
    CloseMismatch = 6043,
    // Execution
    MissingFill = 6060,
    PartialFill = 6061,
    RestingOrder = 6062,
    PositionDeltaMismatch = 6063,
    NotFlatAfterClose = 6064,
    LegPriceOutOfBound = 6065,
    SpreadOutOfBound = 6066,
    ResidualOutOfBound = 6067,
    MathOverflow = 6068,
}

impl GuardError {
    pub const fn code(self) -> u32 {
        self as u32
    }

    pub const fn name(self) -> &'static str {
        match self {
            Self::UnsupportedVersion => "UnsupportedVersion",
            Self::UnknownOperation => "UnknownOperation",
            Self::IntentExpired => "IntentExpired",
            Self::SameMarket => "SameMarket",
            Self::SameTraderAccount => "SameTraderAccount",
            Self::ZeroLots => "ZeroLots",
            Self::BadRatioBound => "BadRatioBound",
            Self::BadArenaCount => "BadArenaCount",
            Self::BadLimitPrice => "BadLimitPrice",
            Self::WalletMustSign => "WalletMustSign",
            Self::WrongPhoenixProgram => "WrongPhoenixProgram",
            Self::WrongLogAuthority => "WrongLogAuthority",
            Self::WrongGlobalConfig => "WrongGlobalConfig",
            Self::WrongAccountOwner => "WrongAccountOwner",
            Self::WrongTraderAccount => "WrongTraderAccount",
            Self::WrongOrderbook => "WrongOrderbook",
            Self::WrongSpline => "WrongSpline",
            Self::WrongArenaAccount => "WrongArenaAccount",
            Self::WrongReceipt => "WrongReceipt",
            Self::WrongSystemProgram => "WrongSystemProgram",
            Self::AccountCount => "AccountCount",
            Self::DuplicateIntent => "DuplicateIntent",
            Self::ReceiptNotExpired => "ReceiptNotExpired",
            Self::UnreadableState => "UnreadableState",
            Self::UnrelatedPosition => "UnrelatedPosition",
            Self::EntryNotFlat => "EntryNotFlat",
            Self::CloseMismatch => "CloseMismatch",
            Self::MissingFill => "MissingFill",
            Self::PartialFill => "PartialFill",
            Self::RestingOrder => "RestingOrder",
            Self::PositionDeltaMismatch => "PositionDeltaMismatch",
            Self::NotFlatAfterClose => "NotFlatAfterClose",
            Self::LegPriceOutOfBound => "LegPriceOutOfBound",
            Self::SpreadOutOfBound => "SpreadOutOfBound",
            Self::ResidualOutOfBound => "ResidualOutOfBound",
            Self::MathOverflow => "MathOverflow",
        }
    }

    pub fn from_code(code: u32) -> Option<Self> {
        ALL.iter().copied().find(|e| e.code() == code)
    }
}

pub const ALL: [GuardError; 36] = [
    GuardError::UnsupportedVersion,
    GuardError::UnknownOperation,
    GuardError::IntentExpired,
    GuardError::SameMarket,
    GuardError::SameTraderAccount,
    GuardError::ZeroLots,
    GuardError::BadRatioBound,
    GuardError::BadArenaCount,
    GuardError::BadLimitPrice,
    GuardError::WalletMustSign,
    GuardError::WrongPhoenixProgram,
    GuardError::WrongLogAuthority,
    GuardError::WrongGlobalConfig,
    GuardError::WrongAccountOwner,
    GuardError::WrongTraderAccount,
    GuardError::WrongOrderbook,
    GuardError::WrongSpline,
    GuardError::WrongArenaAccount,
    GuardError::WrongReceipt,
    GuardError::WrongSystemProgram,
    GuardError::AccountCount,
    GuardError::DuplicateIntent,
    GuardError::ReceiptNotExpired,
    GuardError::UnreadableState,
    GuardError::UnrelatedPosition,
    GuardError::EntryNotFlat,
    GuardError::CloseMismatch,
    GuardError::MissingFill,
    GuardError::PartialFill,
    GuardError::RestingOrder,
    GuardError::PositionDeltaMismatch,
    GuardError::NotFlatAfterClose,
    GuardError::LegPriceOutOfBound,
    GuardError::SpreadOutOfBound,
    GuardError::ResidualOutOfBound,
    GuardError::MathOverflow,
];

impl From<GuardError> for ProgramError {
    fn from(e: GuardError) -> Self {
        ProgramError::Custom(e.code())
    }
}
