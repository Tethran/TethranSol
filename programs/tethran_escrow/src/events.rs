use anchor_lang::prelude::*;

#[event]
pub struct Funded {
    pub milestone_id: [u8; 32],
    pub funder: Pubkey,
    pub amount: u64,
    pub timeout: i64,
    pub card_funded: bool,
}

#[event]
pub struct Approved {
    pub milestone_id: [u8; 32],
}

#[event]
pub struct Disputed {
    pub milestone_id: [u8; 32],
    pub by: Pubkey,
    pub timeout: i64,
}

#[event]
pub struct DecisionCast {
    pub milestone_id: [u8; 32],
    pub by: Pubkey,
    pub release_to_provider: bool,
    pub agreeing: u8,
}

#[event]
pub struct Released {
    pub milestone_id: [u8; 32],
    pub provider: Pubkey,
    pub amount: u64,
    pub fee: u64,
}

#[event]
pub struct Refunded {
    pub milestone_id: [u8; 32],
    pub to: Pubkey,
    pub amount: u64,
}

#[event]
pub struct ReceiptMinted {
    pub milestone_id: [u8; 32],
    pub holder: Pubkey,
    pub amount: u64,
    pub fee: u64,
}

#[event]
pub struct DeliverySubmitted {
    pub milestone_id: [u8; 32],
    pub provider: Pubkey,
    pub verdict_hash: [u8; 32],
    pub delivered_at: i64,
}
