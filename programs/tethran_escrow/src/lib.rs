pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p");

#[program]
pub mod tethran_escrow {
    use super::*;

    pub fn initialize(
        ctx: Context<Initialize>,
        fee_recipient: Pubkey,
        releaser: Pubkey,
        fee_bps: u16,
        min_timeout: u64,
    ) -> Result<()> {
        instructions::initialize::handle_initialize(ctx, fee_recipient, releaser, fee_bps, min_timeout)
    }

    pub fn mint_test_usdc(ctx: Context<MintTestUsdc>, amount: u64) -> Result<()> {
        instructions::mint_test_usdc::handle_mint_test_usdc(ctx, amount)
    }

    pub fn create_and_fund(
        ctx: Context<CreateAndFund>,
        milestone_id: [u8; 32],
        provider: Pubkey,
        arbiter: Pubkey,
        amount: u64,
        timeout: i64,
        card_funded: bool,
        hold_seconds: u32,
    ) -> Result<()> {
        instructions::create_and_fund::handle_create_and_fund(
            ctx,
            milestone_id,
            provider,
            arbiter,
            amount,
            timeout,
            card_funded,
            hold_seconds,
        )
    }

    pub fn approve(ctx: Context<Approve>, _milestone_id: [u8; 32]) -> Result<()> {
        instructions::approve::handle_approve(ctx)
    }

    pub fn dispute(ctx: Context<Dispute>, _milestone_id: [u8; 32]) -> Result<()> {
        instructions::dispute::handle_dispute(ctx)
    }

    pub fn cast_decision(
        ctx: Context<CastDecision>,
        _milestone_id: [u8; 32],
        release_to_provider: bool,
    ) -> Result<()> {
        instructions::cast_decision::handle_cast_decision(ctx, release_to_provider)
    }


    pub fn submit_delivery(
        ctx: Context<SubmitDelivery>,
        _milestone_id: [u8; 32],
        verdict_hash: [u8; 32],
    ) -> Result<()> {
        instructions::submit_delivery::handle_submit_delivery(ctx, _milestone_id, verdict_hash)
    }

    pub fn release(ctx: Context<Release>, _milestone_id: [u8; 32]) -> Result<()> {
        instructions::release::handle_release(ctx)
    }

    pub fn refund(ctx: Context<Refund>, _milestone_id: [u8; 32]) -> Result<()> {
        instructions::refund::handle_refund(ctx)
    }

    pub fn refund_approved(ctx: Context<RefundApproved>, _milestone_id: [u8; 32]) -> Result<()> {
        instructions::refund_approved::handle_refund_approved(ctx)
    }
}
