use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::TethranError;
use crate::events::DeliverySubmitted;
use crate::state::{Milestone, MilestoneState};

#[derive(Accounts)]
#[instruction(milestone_id: [u8; 32])]
pub struct SubmitDelivery<'info> {
    pub provider: Signer<'info>,
    #[account(
        mut,
        seeds = [MILESTONE_SEED, milestone_id.as_ref()],
        bump = milestone.bump
    )]
    pub milestone: Account<'info, Milestone>,
}

pub fn handle_submit_delivery(
    ctx: Context<SubmitDelivery>,
    _milestone_id: [u8; 32],
    verdict_hash: [u8; 32],
) -> Result<()> {
    require!(verdict_hash != [0u8; 32], TethranError::InvalidHash);
    let milestone = &mut ctx.accounts.milestone;
    require!(
        ctx.accounts.provider.key() == milestone.provider,
        TethranError::NotProvider
    );
    require!(
        milestone.state == MilestoneState::Funded
            || milestone.state == MilestoneState::Disputed,
        TethranError::WrongState
    );

    let now = Clock::get()?.unix_timestamp;
    milestone.verdict_hash = verdict_hash;
    milestone.delivered_at = now;

    emit!(DeliverySubmitted {
        milestone_id: milestone.milestone_id,
        provider: ctx.accounts.provider.key(),
        verdict_hash,
        delivered_at: now,
    });
    Ok(())
}
