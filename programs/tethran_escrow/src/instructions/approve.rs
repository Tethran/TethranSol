use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::TethranError;
use crate::events::Approved;
use crate::state::{Milestone, MilestoneState};

#[derive(Accounts)]
#[instruction(milestone_id: [u8; 32])]
pub struct Approve<'info> {
    pub client: Signer<'info>,
    #[account(
        mut,
        seeds = [MILESTONE_SEED, milestone_id.as_ref()],
        bump = milestone.bump,
        has_one = client @ TethranError::NotClient
    )]
    pub milestone: Account<'info, Milestone>,
}

pub fn handle_approve(ctx: Context<Approve>) -> Result<()> {
    let milestone = &mut ctx.accounts.milestone;
    require!(
        milestone.state == MilestoneState::Funded,
        TethranError::WrongState
    );
    let now = Clock::get()?.unix_timestamp;
    require!(now < milestone.timeout, TethranError::TimeoutReached);

    milestone.state = MilestoneState::Approved;
    milestone.approved_at = now;
    emit!(Approved {
        milestone_id: milestone.milestone_id,
    });
    Ok(())
}
