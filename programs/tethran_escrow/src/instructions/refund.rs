use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::error::TethranError;
use crate::events::Refunded;
use crate::state::{Milestone, MilestoneState};

#[derive(Accounts)]
#[instruction(milestone_id: [u8; 32])]
pub struct Refund<'info> {
    #[account(mut)]
    pub crank: Signer<'info>,
    #[account(
        mut,
        seeds = [MILESTONE_SEED, milestone_id.as_ref()],
        bump = milestone.bump
    )]
    pub milestone: Account<'info, Milestone>,
    #[account(seeds = [MINT_SEED], bump)]
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        seeds = [VAULT_SEED, milestone_id.as_ref()],
        bump = milestone.vault_bump
    )]
    pub vault: Account<'info, TokenAccount>,
    /// CHECK: must be the original funder.
    #[account(constraint = funder.key() == milestone.funder @ TethranError::InvalidAddress)]
    pub funder: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = crank,
        associated_token::mint = mint,
        associated_token::authority = funder
    )]
    pub funder_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_refund(ctx: Context<Refund>) -> Result<()> {
    let milestone = &mut ctx.accounts.milestone;
    require!(
        milestone.state == MilestoneState::Funded
            || milestone.state == MilestoneState::Disputed,
        TethranError::WrongState
    );
    let now = Clock::get()?.unix_timestamp;
    require!(now >= milestone.timeout, TethranError::TimeoutNotReached);
    pay_funder(
        milestone,
        &ctx.accounts.vault,
        &ctx.accounts.funder_ata,
        &ctx.accounts.token_program,
    )
}

/// Mark Refunded and move the full amount from the vault to the funder. No fee.
pub fn pay_funder<'info>(
    milestone: &mut Account<'info, Milestone>,
    vault: &Account<'info, TokenAccount>,
    funder_ata: &Account<'info, TokenAccount>,
    _token_program: &Program<'info, Token>,
) -> Result<()> {
    let amount = milestone.amount;
    let mid = milestone.milestone_id;
    let bump = milestone.bump;
    let seeds: &[&[u8]] = &[MILESTONE_SEED, mid.as_ref(), &[bump]];
    token::transfer(
        CpiContext::new_with_signer(
            anchor_spl::token::ID,
            Transfer {
                from: vault.to_account_info(),
                to: funder_ata.to_account_info(),
                authority: milestone.to_account_info(),
            },
            &[seeds],
        ),
        amount,
    )?;
    milestone.state = MilestoneState::Refunded;
    emit!(Refunded {
        milestone_id: mid,
        to: milestone.funder,
        amount,
    });
    Ok(())
}
