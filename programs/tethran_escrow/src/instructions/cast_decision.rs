use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::*;
use crate::error::TethranError;
use crate::events::{Approved, DecisionCast};
use crate::instructions::refund::pay_funder;
use crate::state::{Milestone, MilestoneState};

#[derive(Accounts)]
#[instruction(milestone_id: [u8; 32])]
pub struct CastDecision<'info> {
    #[account(mut)]
    pub party: Signer<'info>,
    #[account(
        mut,
        seeds = [MILESTONE_SEED, milestone_id.as_ref()],
        bump = milestone.bump
    )]
    pub milestone: Account<'info, Milestone>,
    #[account(
        seeds = [MINT_SEED],
        bump
    )]
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        seeds = [VAULT_SEED, milestone_id.as_ref()],
        bump = milestone.vault_bump
    )]
    pub vault: Account<'info, TokenAccount>,
    /// CHECK: funder is stored on the milestone; ATA is created if needed.
    #[account(constraint = funder.key() == milestone.funder @ TethranError::InvalidAddress)]
    pub funder: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = party,
        associated_token::mint = mint,
        associated_token::authority = funder
    )]
    pub funder_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_cast_decision(ctx: Context<CastDecision>, release_to_provider: bool) -> Result<()> {
    let milestone = &mut ctx.accounts.milestone;
    require!(
        milestone.state == MilestoneState::Disputed,
        TethranError::WrongState
    );
    let now = Clock::get()?.unix_timestamp;
    require!(now < milestone.timeout, TethranError::DisputeWindowOver);

    let signer = ctx.accounts.party.key();
    milestone.record_vote(signer, release_to_provider)?;
    let agreeing = milestone.agreeing_votes(release_to_provider);
    emit!(DecisionCast {
        milestone_id: milestone.milestone_id,
        by: signer,
        release_to_provider,
        agreeing,
    });

    if agreeing < 2 {
        return Ok(());
    }

    if release_to_provider {
        milestone.state = MilestoneState::Approved;
        milestone.approved_at = now;
        emit!(Approved {
            milestone_id: milestone.milestone_id,
        });
        Ok(())
    } else {
        pay_funder(
            milestone,
            &ctx.accounts.vault,
            &ctx.accounts.funder_ata,
            &ctx.accounts.token_program,
        )
    }
}
