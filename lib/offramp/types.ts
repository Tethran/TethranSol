export type PayoutStatus = "pending" | "paid" | "failed";

export interface RateQuote {
  /** Naira per 1 USDC. */
  rate: number;
  source: "textile" | "frankfurter" | "fixed";
  sourceLabel: string;
  asOf: string;
  fallback: boolean;
}

export interface CashOutQuote extends RateQuote {
  usdc: number;
  ngn: number;
}

export interface BankAccount {
  bankCode: string;
  bankName: string;
  accountNumber: string;
}

export interface PayoutRecord {
  id: string;
  status: PayoutStatus;
  usdc: number;
  ngn: number;
  rate: number;
  rateSource: string;
  rateSourceLabel: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  memo: string;
  settlement: string;
  tx: string | null;
  explorer: string | null;
  createdAt: string;
  updatedAt: string;
  provider: "sandbox" | "pollar";
  /** Honest label shown in the UI. */
  sandbox: true;
  milestoneId?: string;
  note: string;
}

export interface CreatePayoutInput {
  quote: CashOutQuote;
  bank: BankAccount;
  settlement: string;
  memo: string;
  milestoneId?: string;
}

export interface OffRampProvider {
  id: "sandbox" | "pollar";
  label: string;
  /** Always false in this weekend build. Never claim a live naira ramp. */
  live: false;
  quote(usdc: number): Promise<CashOutQuote>;
  createPayout(input: CreatePayoutInput): PayoutRecord;
  /** After the on-chain USDC transfer confirms, mark the sandbox payout paid. */
  markPaid(id: string, tx: string, explorer: string): PayoutRecord;
  markFailed(id: string, reason: string): PayoutRecord;
  get(id: string): PayoutRecord | null;
  list(): PayoutRecord[];
}
