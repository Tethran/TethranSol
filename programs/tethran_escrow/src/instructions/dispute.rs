use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::TethranError;
use crate::events::Disputed;
use crate::state::{Milestone, MilestoneState};

#[derive(Accounts)]
#[instruction(milestone_id: [u8; 32])]
pub struct Dispute<'info> {
    pub party: Signer<'info>,
    #[account(
        mut,
        seeds = [MILESTONE_SEED, milestone_id.as_ref()],
        bump = milestone.bump
    )]
    pub milestone: Account<'info, Milestone>,
}

pub fn handle_dispute(ctx: Context<Dispute>) -> Result<()> {
    let milestone = &mut ctx.accounts.milestone;
    require!(
        milestone.state == MilestoneState::Funded,
        TethranError::WrongState
    );
    let party = ctx.accounts.party.key();
    require!(
        party == milestone.client || party == milestone.provider,
        TethranError::NotParty
    );
    let now = Clock::get()?.unix_timestamp;
    require!(now < milestone.timeout, TethranError::TimeoutReached);

    milestone.state = MilestoneState::Disputed;
    milestone.disputed = true;
    let window_end = now.saturating_add(DISPUTE_WINDOW);
    if milestone.timeout < window_end {
        milestone.timeout = window_end;
    }
    emit!(Disputed {
        milestone_id: milestone.milestone_id,
        by: party,
        timeout: milestone.timeout,
    });
    Ok(())
}
