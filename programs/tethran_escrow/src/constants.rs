use anchor_lang::prelude::*;

#[constant]
pub const CONFIG_SEED: &[u8] = b"config";

#[constant]
pub const MINT_SEED: &[u8] = b"mint";

#[constant]
pub const MILESTONE_SEED: &[u8] = b"milestone";

#[constant]
pub const VAULT_SEED: &[u8] = b"vault";

#[constant]
pub const RECEIPT_SEED: &[u8] = b"receipt";

/// 5% platform fee, paid by the freelancer on release.
#[constant]
pub const DEFAULT_FEE_BPS: u16 = 500;

#[constant]
pub const BPS_DENOMINATOR: u64 = 10_000;

#[constant]
pub const USDC_DECIMALS: u8 = 6;

/// A dispute leaves at least this long before a timeout refund applies.
#[constant]
pub const DISPUTE_WINDOW: i64 = 7 * 24 * 60 * 60;

/// Upper bound for the (optional) card chargeback hold.
#[constant]
pub const MAX_HOLD: u32 = 30 * 24 * 60 * 60;

/// After the hold, the funder may rescue an unreleased Approved milestone.
#[constant]
pub const RELEASE_GRACE: i64 = 3 * 24 * 60 * 60;
