import { describe, expect, it } from "vitest";
import { classifyWalletError, shortAddress } from "@/wallet/external";
import { isPubkey, samePubkey } from "@escrow";

const PK = "CHU2XkUHNDVNeQDUWAkLvsW9SGYLJCycLqNiW2pi5rZq";

describe("solana addresses and wallet errors", () => {
  it("shortens a public key without lowercasing", () => {
    expect(shortAddress(PK)).toBe("CHU2…5rZq");
    expect(isPubkey(PK)).toBe(true);
    expect(isPubkey(PK.toLowerCase())).toBe(false);
    expect(samePubkey(PK, PK)).toBe(true);
    expect(samePubkey(PK, PK.toLowerCase())).toBe(false);
  });

  it("a declined request says so plainly", () => {
    expect(classifyWalletError(new Error("User rejected the request.")).code).toBe("REJECTED");
    expect(classifyWalletError(new Error("boom")).code).toBe("WALLET_ERROR");
  });
});
