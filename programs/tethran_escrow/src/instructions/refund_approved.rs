use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::*;
use crate::error::TethranError;
use crate::instructions::refund::pay_funder;
use crate::state::{Config, Milestone, MilestoneState};

#[derive(Accounts)]
#[instruction(milestone_id: [u8; 32])]
pub struct RefundApproved<'info> {
    #[account(mut)]
    pub signer: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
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
        payer = signer,
        associated_token::mint = mint,
        associated_token::authority = funder
    )]
    pub funder_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_refund_approved(ctx: Context<RefundApproved>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let milestone = &mut ctx.accounts.milestone;
    require!(
        milestone.state == MilestoneState::Approved,
        TethranError::WrongState
    );
    let hold_end = milestone.hold_end();
    let signer = ctx.accounts.signer.key();
    let chargeback = signer == ctx.accounts.config.releaser && now < hold_end;
    let rescue = signer == milestone.funder && now >= hold_end.saturating_add(RELEASE_GRACE);
    require!(chargeback || rescue, TethranError::RefundNotAllowed);

    pay_funder(
        milestone,
        &ctx.accounts.vault,
        &ctx.accounts.funder_ata,
        &ctx.accounts.token_program,
    )
}
