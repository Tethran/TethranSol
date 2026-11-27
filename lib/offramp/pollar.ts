import type { CreatePayoutInput, OffRampProvider, PayoutRecord } from "./types";
import { quoteUsdcToNgn } from "./rates";

/**
 * NGN cash-out via Pollar is not available. Pollar ramps (docs.pollar.xyz)
 * cover LatAm corridors (BRL, COP, MXN, BOB); they are not a Nigerian naira
 * off-ramp. The freelancer wallet + Solana stablecoin send/receive path lives
 * in the app (`PollarWallet`, gated by VITE_POLLAR_API_KEY). This provider
 * stays on the OffRampProvider interface so a future NGN rail can implement
 * the same methods. It must not be presented as a live naira payout.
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
