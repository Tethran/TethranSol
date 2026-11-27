use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::error::TethranError;
use crate::events::Funded;
use crate::state::{Config, Milestone, MilestoneState};

#[derive(Accounts)]
#[instruction(milestone_id: [u8; 32])]
pub struct CreateAndFund<'info> {
    #[account(mut)]
    pub client: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = mint @ TethranError::MintMismatch
    )]
    pub config: Account<'info, Config>,
    #[account(
        seeds = [MINT_SEED],
        bump = config.mint_bump
    )]
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = client,
        space = 8 + Milestone::INIT_SPACE,
        seeds = [MILESTONE_SEED, milestone_id.as_ref()],
        bump
    )]
    pub milestone: Account<'info, Milestone>,
    #[account(
        init,
        payer = client,
        token::mint = mint,
        token::authority = milestone,
        seeds = [VAULT_SEED, milestone_id.as_ref()],
        bump
    )]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = client
    )]
    pub client_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_and_fund(
    ctx: Context<CreateAndFund>,
    milestone_id: [u8; 32],
    provider: Pubkey,
    arbiter: Pubkey,
    amount: u64,
    timeout: i64,
    card_funded: bool,
    hold_seconds: u32,
) -> Result<()> {
    let client = ctx.accounts.client.key();
    require!(provider != Pubkey::default(), TethranError::ZeroAddress);
    require!(arbiter != Pubkey::default(), TethranError::ZeroAddress);
    require!(
        client != provider && client != arbiter && provider != arbiter,
        TethranError::PartiesNotDistinct
    );
    require!(amount > 0, TethranError::ZeroAmount);
    require!(hold_seconds <= MAX_HOLD, TethranError::HoldTooLong);

    let now = Clock::get()?.unix_timestamp;
    let earliest = now.saturating_add(ctx.accounts.config.min_timeout as i64);
    require!(timeout >= earliest, TethranError::TimeoutTooSoon);

    let milestone = &mut ctx.accounts.milestone;
    milestone.funder = client;
    milestone.client = client;
    milestone.provider = provider;
    milestone.arbiter = arbiter;
    milestone.amount = amount;
    milestone.timeout = timeout;
    milestone.approved_at = 0;
    milestone.hold_seconds = hold_seconds;
    milestone.card_funded = card_funded;
    milestone.state = MilestoneState::Funded;
    milestone.client_vote = None;
    milestone.provider_vote = None;
    milestone.arbiter_vote = None;
    milestone.milestone_id = milestone_id;
    milestone.verdict_hash = [0u8; 32];
    milestone.delivered_at = 0;
    milestone.disputed = false;
    milestone.bump = ctx.bumps.milestone;
    milestone.vault_bump = ctx.bumps.vault;

    token::transfer(
        CpiContext::new(
            anchor_spl::token::ID,
            Transfer {
                from: ctx.accounts.client_ata.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.client.to_account_info(),
            },
        ),
        amount,
    )?;

    emit!(Funded {
        milestone_id,
        funder: client,
        amount,
        timeout,
        card_funded,
    });
    Ok(())
}
