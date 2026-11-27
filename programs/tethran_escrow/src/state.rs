use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub authority: Pubkey,
    pub mint: Pubkey,
    pub fee_recipient: Pubkey,
    /// May refund an Approved, card-funded milestone during the hold (chargeback).
    pub releaser: Pubkey,
    pub fee_bps: u16,
    pub min_timeout: u64,
    pub bump: u8,
    pub mint_bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum MilestoneState {
    Funded,
    Approved,
    Disputed,
    Released,
    Refunded,
}

#[account]
#[derive(InitSpace)]
pub struct Milestone {
    pub funder: Pubkey,
    pub client: Pubkey,
    pub provider: Pubkey,
    pub arbiter: Pubkey,
    pub amount: u64,
    pub timeout: i64,
    pub approved_at: i64,
    pub hold_seconds: u32,
    pub card_funded: bool,
    pub state: MilestoneState,
    /// true = release to provider, false = refund the funder.
    pub client_vote: Option<bool>,
    pub provider_vote: Option<bool>,
    pub arbiter_vote: Option<bool>,
    pub milestone_id: [u8; 32],
    /// SHA-256 of the off-chain delivery verdict JSON (zeros until submitted).
    pub verdict_hash: [u8; 32],
    pub delivered_at: i64,
    /// Set when a party opens a dispute (survives later Approved/Released).
    pub disputed: bool,
    pub bump: u8,
    pub vault_bump: u8,
}

impl Milestone {
    pub fn hold_end(&self) -> i64 {
        if self.card_funded {
            self.approved_at.saturating_add(self.hold_seconds as i64)
        } else {
            self.approved_at
        }
    }

    pub fn record_vote(&mut self, signer: Pubkey, release_to_provider: bool) -> Result<()> {
        use crate::error::TethranError;
        if signer == self.client {
            require!(self.client_vote.is_none(), TethranError::AlreadyVoted);
            self.client_vote = Some(release_to_provider);
        } else if signer == self.provider {
            require!(self.provider_vote.is_none(), TethranError::AlreadyVoted);
            self.provider_vote = Some(release_to_provider);
        } else if signer == self.arbiter {
            require!(self.arbiter_vote.is_none(), TethranError::AlreadyVoted);
            self.arbiter_vote = Some(release_to_provider);
        } else {
            return err!(TethranError::NotParty);
        }
        Ok(())
    }

    pub fn agreeing_votes(&self, release_to_provider: bool) -> u8 {
        let mut n = 0u8;
        if self.client_vote == Some(release_to_provider) {
            n += 1;
        }
        if self.provider_vote == Some(release_to_provider) {
            n += 1;
        }
        if self.arbiter_vote == Some(release_to_provider) {
            n += 1;
        }
        n
    }
}

#[account]
#[derive(InitSpace)]
pub struct Receipt {
    pub milestone_id: [u8; 32],
    pub holder: Pubkey,
    pub amount: u64,
    pub fee: u64,
    pub minted_at: i64,
    /// Copied from the milestone at release (zeros if no delivery was submitted).
    pub verdict_hash: [u8; 32],
    pub client: Pubkey,
    pub disputed: bool,
    /// True when delivery was submitted at or before timeout, or was never submitted
    /// (the client approved without a formal on-chain delivery).
    pub on_time: bool,
    pub bump: u8,
}

/// Round-half-up of amount * fee_bps / 10_000.
pub fn platform_fee(amount: u64, fee_bps: u16) -> Result<u64> {
    use crate::constants::BPS_DENOMINATOR;
    use crate::error::TethranError;
    require!((fee_bps as u64) <= BPS_DENOMINATOR, TethranError::InvalidFeeBps);
    let raw = amount as u128 * fee_bps as u128;
    let fee = (raw + (BPS_DENOMINATOR as u128 / 2)) / BPS_DENOMINATOR as u128;
    let fee = u64::try_from(fee).map_err(|_| error!(TethranError::FeeMath))?;
    require!(fee <= amount, TethranError::FeeMath);
    Ok(fee)
}
