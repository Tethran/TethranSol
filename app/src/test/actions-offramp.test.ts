import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { buildPayActionUrl, dialToUrl, milestoneIdFromHex, milestoneIdToHex, parsePayParams } from "@actions";
import { isNuban, findBank, quoteFromRate } from "@offramp";

describe("pay action URLs", () => {
  it("round-trips milestone id and builds a dial.to blink URL", () => {
    const id = Array.from({ length: 32 }, (_, i) => i);
    const provider = Keypair.generate().publicKey.toBase58();
    const arbiter = Keypair.generate().publicKey.toBase58();
    const url = buildPayActionUrl("https://example.com", {
      milestoneId: id,
      amountUsd: 400,
      provider,
      arbiter,
      timeoutUnix: 2_000_000_000,
      title: "Logo design",
    });
    const parsed = parsePayParams(new URL(url));
    expect(milestoneIdToHex(parsed.milestoneId)).toBe(milestoneIdToHex(id));
    expect(milestoneIdFromHex(milestoneIdToHex(id))).toEqual(id);
    expect(parsed.amount).toBe(400_000_000n);
    expect(parsed.provider.toBase58()).toBe(provider);
    const blink = dialToUrl(url);
    expect(blink.startsWith("https://dial.to/?action=")).toBe(true);
    expect(decodeURIComponent(new URL(blink).searchParams.get("action") ?? "")).toBe(`solana-action:${url}`);
  });
});

describe("naira sandbox helpers", () => {
  it("accepts a 10-digit NUBAN and known bank codes", () => {
    expect(isNuban("0123456789")).toBe(true);
    expect(isNuban("123")).toBe(false);
    expect(findBank("058")?.name).toMatch(/Guaranty Trust/);
  });

  it("quotes naira from a labelled rate", () => {
    const q = quoteFromRate(10, { rate: 1500, source: "fixed", sourceLabel: "fixed", asOf: "2026-11-27T00:00:00.000Z", fallback: true });
    expect(q.ngn).toBe(15000);
    expect(q.fallback).toBe(true);
  });
});
