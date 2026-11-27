import type { CreatePayoutInput, OffRampProvider, PayoutRecord } from "./types";
import { quoteUsdcToNgn } from "./rates";

/**
 * Pollar-shaped stub. Research (docs.pollar.xyz, Nov 2026):
 * Pollar ramps today cover LatAm corridors (BRL, COP, MXN, BOB) via providers
 * such as Abroad and Etherfuse. The testnet sandbox anchor is for ARS, PEN and
 * COP on Stellar — not NGN, and not Solana USDC. There is no usable NGN
 * off-ramp or key-free Solana sandbox we can wire this weekend.
 *
 * This provider exists so a later Pollar (or Weave) integration can implement
 * the same OffRampProvider interface. It must not be presented as live.
 */
export const pollarProvider: OffRampProvider = {
  id: "pollar",
  label: "Pollar (not available for NGN)",
  live: false,
  quote: (usdc) => quoteUsdcToNgn(usdc),
  createPayout(_input: CreatePayoutInput): PayoutRecord {
    throw new Error(
      "Pollar does not offer a Nigerian naira off-ramp yet (docs.pollar.xyz: current providers settle BRL, COP, MXN, BOB; the sandbox anchor is Stellar ARS/PEN/COP). This demo uses the sandbox payout instead.",
    );
  },
  markPaid(): PayoutRecord {
    throw new Error("Pollar NGN off-ramp is not wired.");
  },
  markFailed(): PayoutRecord {
    throw new Error("Pollar NGN off-ramp is not wired.");
  },
  get() {
    return null;
  },
  list() {
    return [];
  },
};
