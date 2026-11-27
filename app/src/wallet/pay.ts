import { usdToBase, type ClusterName } from "@escrow";
import { clusterLabel } from "./external";

export interface DepositCall {
  amountUsd: number;
  from: string;
  recipient: { address: string; name: string };
  token_symbol: string;
  cluster: ClusterName;
}
export type TxState = "none" | "pending" | "confirmed" | "failed";
export interface DepositReview {
  from: string;
  recipientName: string;
  recipientAddress: string;
  network: string;
  amount: string;
  feeNote: string;
  canSend: boolean;
  blocked: { code: string; detail: string }[];
}

export function reviewDeposit(call: DepositCall, account: string | null): DepositReview {
  const blocked: { code: string; detail: string }[] = [];
  if (!account) blocked.push({ code: "NOT_CONNECTED", detail: "Connect a Solana wallet first." });
  if (account && account !== call.from) {
    blocked.push({ code: "NOT_THE_CLIENT", detail: "This milestone's client is another address; only the client's wallet can fund it." });
  }
  return {
    from: account ?? "",
    recipientName: call.recipient.name,
    recipientAddress: call.recipient.address,
    network: clusterLabel(call.cluster),
    amount: call.amountUsd.toString(),
    feeNote: "Network fee is paid in SOL, separately from the USDC amount.",
    canSend: blocked.length === 0,
    blocked,
  };
}

export { usdToBase };
