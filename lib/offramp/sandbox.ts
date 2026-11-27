import { quoteUsdcToNgn } from "./rates";
import { loadPayouts, upsertPayout, newPayoutId } from "./store";
import type { CreatePayoutInput, OffRampProvider, PayoutRecord } from "./types";

const NOTE = "Sandbox payout — no naira is sent to a real bank. USDC is transferred on-chain to a settlement address with a memo. This is not a live off-ramp.";

export const sandboxNgnProvider: OffRampProvider = {
  id: "sandbox",
  label: "Sandbox NGN (demo)",
  live: false,
  quote: (usdc) => quoteUsdcToNgn(usdc),
  createPayout(input: CreatePayoutInput): PayoutRecord {
    const now = new Date().toISOString();
    const id = newPayoutId();
    const memo = (input.memo || "tethran:payout:{id}").replaceAll("{id}", id);
    const row: PayoutRecord = {
      id,
      status: "pending",
      usdc: input.quote.usdc,
      ngn: input.quote.ngn,
      rate: input.quote.rate,
      rateSource: input.quote.source,
      rateSourceLabel: input.quote.sourceLabel,
      bankCode: input.bank.bankCode,
      bankName: input.bank.bankName,
      accountNumber: input.bank.accountNumber,
      memo,
      settlement: input.settlement,
      tx: null,
      explorer: null,
      createdAt: now,
      updatedAt: now,
      provider: "sandbox",
      sandbox: true,
      note: NOTE,
    };
    if (input.milestoneId) row.milestoneId = input.milestoneId;
    return upsertPayout(row);
  },
  markPaid(id, tx, explorer): PayoutRecord {
    const cur = loadPayouts().find((x) => x.id === id);
    if (!cur) throw new Error("Payout not found");
    return upsertPayout({ ...cur, status: "paid", tx, explorer, updatedAt: new Date().toISOString() });
  },
  markFailed(id, reason): PayoutRecord {
    const cur = loadPayouts().find((x) => x.id === id);
    if (!cur) throw new Error("Payout not found");
    return upsertPayout({ ...cur, status: "failed", note: `${NOTE} ${reason}`, updatedAt: new Date().toISOString() });
  },
  get(id) {
    return loadPayouts().find((x) => x.id === id) ?? null;
  },
  list: loadPayouts,
};
