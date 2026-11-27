use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount};

use crate::constants::*;
use crate::error::TethranError;
use crate::state::Config;

#[derive(Accounts)]
pub struct MintTestUsdc<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: destination owner of the test-token ATA.
    pub recipient: UncheckedAccount<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = mint @ TethranError::MintMismatch
    )]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [MINT_SEED],
        bump = config.mint_bump
    )]
    pub mint: Account<'info, Mint>,
    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = mint,
        associated_token::authority = recipient
    )]
    pub recipient_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_mint_test_usdc(ctx: Context<MintTestUsdc>, amount: u64) -> Result<()> {
    require!(amount > 0, TethranError::ZeroAmount);
    let bump = ctx.accounts.config.bump;
    let seeds: &[&[u8]] = &[CONFIG_SEED, &[bump]];
    token::mint_to(
        CpiContext::new_with_signer(
            anchor_spl::token::ID,
            MintTo {
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.recipient_ata.to_account_info(),
                authority: ctx.accounts.config.to_account_info(),
            },
            &[seeds],
        ),
        amount,
    )?;
    Ok(())
}
