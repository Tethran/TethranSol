use anchor_lang::prelude::*;

#[error_code]
pub enum TethranError {
    #[msg("A milestone with this id already exists")]
    MilestoneExists,
    #[msg("A required account or pubkey is missing")]
    ZeroAddress,
    #[msg("This address cannot be used here")]
    InvalidAddress,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Client, provider and arbiter must be distinct")]
    PartiesNotDistinct,
    #[msg("Timeout is too soon relative to min_timeout")]
    TimeoutTooSoon,
    #[msg("Chargeback hold exceeds the maximum")]
    HoldTooLong,
    #[msg("Milestone is not in the required state")]
    WrongState,
    #[msg("Only the client may perform this action")]
    NotClient,
    #[msg("Only a party to this milestone may perform this action")]
    NotParty,
    #[msg("The chargeback hold is still active")]
    HoldActive,
    #[msg("The timeout has not been reached")]
    TimeoutNotReached,
    #[msg("The timeout has already been reached")]
    TimeoutReached,
    #[msg("The dispute window is over")]
    DisputeWindowOver,
    #[msg("This party has already voted")]
    AlreadyVoted,
    #[msg("A refund is not allowed in this situation")]
    RefundNotAllowed,
    #[msg("Fee basis points are invalid")]
    InvalidFeeBps,
    #[msg("Fee calculation failed")]
    FeeMath,
    #[msg("Config mint does not match the provided mint")]
    MintMismatch,
    #[msg("Only the config authority may perform this action")]
    Unauthorized,
    #[msg("Only the provider may perform this action")]
    NotProvider,
    #[msg("Verdict hash must be a non-zero SHA-256")]
    InvalidHash,
}
