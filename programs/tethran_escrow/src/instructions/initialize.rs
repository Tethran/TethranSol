use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token};

use crate::constants::*;
use crate::error::TethranError;
use crate::state::Config;

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = authority,
        mint::decimals = USDC_DECIMALS,
        mint::authority = config,
        seeds = [MINT_SEED],
        bump
    )]
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize(
    ctx: Context<Initialize>,
    fee_recipient: Pubkey,
    releaser: Pubkey,
    fee_bps: u16,
    min_timeout: u64,
) -> Result<()> {
    require!(fee_recipient != Pubkey::default(), TethranError::ZeroAddress);
    require!(releaser != Pubkey::default(), TethranError::ZeroAddress);
    require!((fee_bps as u64) <= BPS_DENOMINATOR, TethranError::InvalidFeeBps);
    require!(min_timeout > 0, TethranError::TimeoutTooSoon);

    let config = &mut ctx.accounts.config;
    config.authority = ctx.accounts.authority.key();
    config.mint = ctx.accounts.mint.key();
    config.fee_recipient = fee_recipient;
    config.releaser = releaser;
    config.fee_bps = fee_bps;
    config.min_timeout = min_timeout;
    config.bump = ctx.bumps.config;
    config.mint_bump = ctx.bumps.mint;
    Ok(())
}
