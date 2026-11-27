use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::error::TethranError;
use crate::events::{ReceiptMinted, Released};
use crate::state::{platform_fee, Config, Milestone, MilestoneState, Receipt};

#[derive(Accounts)]
#[instruction(milestone_id: [u8; 32])]
pub struct Release<'info> {
    #[account(mut)]
    pub crank: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = mint @ TethranError::MintMismatch
    )]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [MILESTONE_SEED, milestone_id.as_ref()],
        bump = milestone.bump
    )]
    pub milestone: Account<'info, Milestone>,
    #[account(
        seeds = [MINT_SEED],
        bump = config.mint_bump
    )]
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        seeds = [VAULT_SEED, milestone_id.as_ref()],
        bump = milestone.vault_bump
    )]
    pub vault: Account<'info, TokenAccount>,
    /// CHECK: must be the milestone provider.
    #[account(constraint = provider.key() == milestone.provider @ TethranError::InvalidAddress)]
    pub provider: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = crank,
        associated_token::mint = mint,
        associated_token::authority = provider
    )]
    pub provider_ata: Account<'info, TokenAccount>,
    /// CHECK: must match config.fee_recipient.
    #[account(constraint = fee_recipient.key() == config.fee_recipient @ TethranError::InvalidAddress)]
    pub fee_recipient: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = crank,
        associated_token::mint = mint,
        associated_token::authority = fee_recipient
    )]
    pub fee_recipient_ata: Account<'info, TokenAccount>,
    #[account(
        init,
        payer = crank,
        space = 8 + Receipt::INIT_SPACE,
        seeds = [RECEIPT_SEED, milestone_id.as_ref()],
        bump
    )]
    pub receipt: Account<'info, Receipt>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_release(ctx: Context<Release>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    {
        let milestone = &ctx.accounts.milestone;
        require!(
            milestone.state == MilestoneState::Approved,
            TethranError::WrongState
        );
        let hold_end = milestone.hold_end();
        require!(now >= hold_end, TethranError::HoldActive);
    }

    let fee = platform_fee(ctx.accounts.milestone.amount, ctx.accounts.config.fee_bps)?;
    let net = ctx.accounts.milestone.amount.checked_sub(fee).ok_or(TethranError::FeeMath)?;

    let mid = ctx.accounts.milestone.milestone_id;
    let bump = ctx.accounts.milestone.bump;
    let seeds: &[&[u8]] = &[MILESTONE_SEED, mid.as_ref(), &[bump]];

    if net > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                anchor_spl::token::ID,
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.provider_ata.to_account_info(),
                    authority: ctx.accounts.milestone.to_account_info(),
                },
                &[seeds],
            ),
            net,
        )?;
    }
    if fee > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                anchor_spl::token::ID,
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.fee_recipient_ata.to_account_info(),
                    authority: ctx.accounts.milestone.to_account_info(),
                },
                &[seeds],
            ),
            fee,
        )?;
    }

    let milestone = &mut ctx.accounts.milestone;
    milestone.state = MilestoneState::Released;

    let receipt = &mut ctx.accounts.receipt;
    receipt.milestone_id = mid;
    receipt.holder = ctx.accounts.provider.key();
    receipt.amount = milestone.amount;
    receipt.fee = fee;
    receipt.minted_at = now;
    receipt.verdict_hash = milestone.verdict_hash;
    receipt.client = milestone.client;
    receipt.disputed = milestone.disputed;
    receipt.on_time = milestone.delivered_at == 0 || milestone.delivered_at <= milestone.timeout;
    receipt.bump = ctx.bumps.receipt;

    emit!(Released {
        milestone_id: mid,
        provider: ctx.accounts.provider.key(),
        amount: net,
        fee,
    });
    emit!(ReceiptMinted {
        milestone_id: mid,
        holder: ctx.accounts.provider.key(),
        amount: milestone.amount,
        fee,
    });
    Ok(())
}
