// Screens import only from here. The default implementation talks to the Solana program
// (app/src/api/solana-api.ts) and stores contract metadata in this browser.
export { ApiError, API_BASE } from "./http";
export { reasonInfo, POLICY_ESCALATE_CODES, POLICY_REJECT_CODES } from "./reasons";
export { DEMO_LABEL, type Via } from "./wallet";
export {
  api,
  PROVIDER_ID,
  EARNINGS_ID,
  WALLET_USERS,
  type WalletUser,
} from "./solana-api";

import { POLICY_ESCALATE_CODES, POLICY_REJECT_CODES } from "./reasons";

export function checkPolicy(amount: number, limit: number, opts: { injected?: boolean; payeeApproved?: boolean; milestoneAmount?: number } = {}) {
  const rejected: string[] = [];
  const escalated: string[] = [];
  if (amount === 0) rejected.push("ZERO_AMOUNT_PAYOUT");
  if (amount > 0) {
    if (opts.payeeApproved === false) rejected.push("PAYEE_NOT_ALLOWED");
    if (amount > limit) rejected.push("OVER_PER_TX_CAP");
    if (opts.milestoneAmount !== undefined && amount > opts.milestoneAmount) rejected.push("OVER_MILESTONE_AMOUNT");
  }
  if (opts.injected) escalated.push("INJECTION_FLAGGED");
  if (rejected.length > 0) return { decision: "REJECTED" as const, reasons: rejected };
  if (escalated.length > 0) return { decision: "ESCALATED" as const, reasons: escalated };
  return { decision: "APPROVED" as const, reasons: [] as string[] };
}

export const POLICY_CODES = { rejected: POLICY_REJECT_CODES, escalated: POLICY_ESCALATE_CODES };
