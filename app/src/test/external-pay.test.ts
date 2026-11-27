import { describe, expect, it } from "vitest";
import { reviewDeposit, type DepositCall } from "@/wallet/pay";

const CLIENT = "CHU2XkUHNDVNeQDUWAkLvsW9SGYLJCycLqNiW2pi5rZq";
const call: DepositCall = {
  amountUsd: 400,
  from: CLIENT,
  recipient: { address: "AmaraProvider11111111111111111111111111111", name: "Escrow vault (freelancer is paid on release)" },
  token_symbol: "test USDC",
  cluster: "devnet",
};

describe("connected wallet: review deposit", () => {
  it("shows recipient, network, amount and can send when the client is connected", () => {
    const r = reviewDeposit(call, CLIENT);
    expect(r.recipientName).toBe("Escrow vault (freelancer is paid on release)");
    expect(r.network).toBe("Solana devnet");
    expect(r.amount).toBe("400");
    expect(r.canSend).toBe(true);
    expect(r.blocked).toEqual([]);
  });

  it("blocks when no wallet is connected or a different address is connected", () => {
    expect(reviewDeposit(call, null).blocked.map((b) => b.code)).toEqual(["NOT_CONNECTED"]);
    expect(reviewDeposit(call, "SomeOtherAddress1111111111111111111111111").blocked.map((b) => b.code)).toContain("NOT_THE_CLIENT");
  });
});
