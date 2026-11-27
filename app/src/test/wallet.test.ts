import { describe, expect, it } from "vitest";
import { WALLET_USERS } from "@/api";

describe("demo wallet roles", () => {
  it("has two people: the client and the freelancer", () => {
    expect(WALLET_USERS.map((u) => [u.role, u.as])).toEqual([["client", "client"], ["payee_amara", "freelancer"]]);
  });
});
