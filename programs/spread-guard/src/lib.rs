//! Pulse Atomic Spread Guard.
//!
//! One instruction, `execute_pair`, places both legs of a two-market Phoenix pair through typed CPIs and checks the
//! economics of what actually executed before the transaction can commit. Solana already reverts every change when an
//! instruction fails; the Guard adds the pair's own acceptance conditions (exact lots, per-leg price bounds, spread
//! ratio bound, entry residual cap, flat-before-open and flat-after-close).
//!
//! It holds no funds and keeps no delegation: the wallet signs the transaction and Phoenix sees the wallet as the
//! trader. The only account the Guard writes is a small receipt PDA that blocks replay of the same intent.
//!
//! Not audited. Sandbox (local VM) only until the release gates in docs/VERSUS.md are met.

pub mod error;
pub mod intent;
pub mod math;
pub mod state;

#[cfg(any(target_os = "solana", feature = "no-entrypoint", test))]
pub mod processor;

pub use error::GuardError;
pub use intent::{Operation, PairIntent};

pinocchio_pubkey::declare_id!("63rjkajGjZwXfUmLyntds5fLhikacLNXZK4L5os5ErMK");

#[cfg(all(target_os = "solana", not(feature = "no-entrypoint")))]
mod entry {
    use borsh::BorshDeserialize;
    use pinocchio::account_info::AccountInfo;
    use pinocchio::program_error::ProgramError;
    use pinocchio::pubkey::Pubkey;
    use pinocchio::{ProgramResult, entrypoint, msg};

    use crate::intent::{PairIntent, discriminator};

    entrypoint!(process_instruction);

    pub fn process_instruction(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
        if program_id != &crate::ID {
            return Err(ProgramError::IncorrectProgramId);
        }
        if data.len() < 8 {
            return Err(ProgramError::InvalidInstructionData);
        }
        let (tag, rest) = data.split_at(8);
        if tag == discriminator::EXECUTE_PAIR {
            let intent = PairIntent::try_from_slice(rest).map_err(|_| {
                msg!("spread-guard: FAIL UnknownOperation (6001)");
                ProgramError::Custom(crate::GuardError::UnknownOperation.code())
            })?;
            return crate::processor::execute_pair(program_id, accounts, &intent);
        }
        if tag == discriminator::RECLAIM_RECEIPT {
            return crate::processor::reclaim_receipt(program_id, accounts);
        }
        Err(ProgramError::InvalidInstructionData)
    }
}
