import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { firecrawlConfigured, hashableVerdict, htmlToText, parseCriteria, parseGithubUrl, shouldAutoCast } from "@delivery";
import { invoiceNumber } from "@/lib/program";
import { badgeScore, MARKET_CATEGORIES } from "@market";
import { jsonStore } from "../../../lib/store/json";

describe("delivery helpers", () => {
  it("parses GitHub repo and pull URLs", () => {
    expect(parseGithubUrl("https://github.com/Tethran/Tethran")).toEqual({ owner: "Tethran", repo: "Tethran" });
    expect(parseGithubUrl("https://github.com/Tethran/Tethran/pull/12")).toEqual({ owner: "Tethran", repo: "Tethran", pull: 12 });
    expect(parseGithubUrl("https://example.com/foo")).toBeNull();
  });

  it("splits acceptance criteria on newlines and semicolons", () => {
    expect(parseCriteria("Three concepts; one refined\nSource files in Figma")).toEqual([
      "Three concepts",
      "one refined",
      "Source files in Figma",
    ]);
  });

  it("extracts title and text from simple HTML", () => {
    const { title, text } = htmlToText("<html><head><title>Demo app</title></head><body><script>steal()</script><main><h1>Hello</h1><p>Shipped.</p></main></body></html>");
    expect(title).toBe("Demo app");
    expect(text).toContain("Hello");
    expect(text).toContain("Shipped");
    expect(text).not.toContain("steal");
  });

  it("hashes the same verdict canonically", () => {
    const a = hashableVerdict({
      milestoneId: "aa",
      criteria: "Done",
      githubUrl: "https://github.com/a/b",
      liveUrl: "",
      notes: "ok",
      checks: [{ criterion: "Done", status: "met", reason: "yes" }],
      outcome: "pass",
      confidence: 0.9,
      summary: "Looks good",
      agentMode: "live",
    });
    const b = hashableVerdict({
      summary: "Looks good",
      agentMode: "live",
      confidence: 0.9,
      outcome: "pass",
      checks: [{ reason: "yes", status: "met", criterion: "Done" }],
      notes: "ok",
      liveUrl: "",
      githubUrl: "https://github.com/a/b",
      criteria: "Done",
      milestoneId: "aa",
    });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("only auto-casts a live pass/fail at or above the threshold", () => {
    expect(shouldAutoCast({ outcome: "pass", confidence: 0.9, agentMode: "live" })).toBe(true);
    expect(shouldAutoCast({ outcome: "pass", confidence: 0.2, agentMode: "live" })).toBe(false);
    expect(shouldAutoCast({ outcome: "pass", confidence: 0.9, agentMode: "unavailable" })).toBe(false);
    expect(shouldAutoCast({ outcome: "unclear", confidence: 0.99, agentMode: "live" })).toBe(false);
  });
});

describe("reputation badge", () => {
  it("starts New and can reach Proven", () => {
    expect(badgeScore({ jobs: 0, earned: 0, disputes: 0, onTime: 0 }).label).toBe("New");
    const proven = badgeScore({ jobs: 8, earned: 4000, disputes: 0, onTime: 8 });
    expect(proven.score).toBeGreaterThanOrEqual(80);
    expect(proven.label).toBe("Proven");
    const dinged = badgeScore({ jobs: 4, earned: 400, disputes: 3, onTime: 1 });
    expect(dinged.score).toBeLessThan(proven.score);
  });
});

describe("json store adapter", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
    dirs.length = 0;
    delete process.env["TETHRAN_DATA_DIR"];
  });

  it("stores listings, messages and verdicts", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tethran-store-"));
    dirs.push(dir);
    process.env["TETHRAN_DATA_DIR"] = dir;
    const store = jsonStore();
    expect(MARKET_CATEGORIES).toContain("Web Dev");
    const listing = await store.createListing({
      category: "Web Dev",
      title: "Landing page",
      description: "A marketing site",
      priceNgn: 100000,
      portfolioUrl: "https://example.com",
      wallet: "HtqsS1WZUHJb3Pa2bvz3S4xuHDgunxT5g72SHBBgsCcZ",
      demo: false,
    });
    expect((await store.listListings("Web Dev")).map((l) => l.id)).toContain(listing.id);
    const msg = await store.addMessage({ milestoneId: "aa".repeat(32), fromWallet: listing.wallet, body: "Hello" });
    expect((await store.listMessages("aa".repeat(32)))[0]?.id).toBe(msg.id);
    const v = await store.putVerdict({
      milestoneId: "bb".repeat(32),
      hash: "ab".repeat(32),
      payload: { outcome: "pass" },
      createdAt: new Date().toISOString(),
    });
    expect((await store.getVerdictByHash(v.hash))?.milestoneId).toBe(v.milestoneId);
  });
});

describe("invoice numbers and Firecrawl gating", () => {
  it("builds INV- from the first eight hex chars", () => {
    expect(invoiceNumber("915beaebe665716ad0c077a6de66ce98")).toBe("INV-915BEAEB");
    expect(invoiceNumber("")).toBe("INV-PDA");
  });

  it("does not claim Firecrawl when the API key is unset", () => {
    const prev = process.env["FIRECRAWL_API_KEY"];
    delete process.env["FIRECRAWL_API_KEY"];
    expect(firecrawlConfigured()).toBe(false);
    if (prev !== undefined) process.env["FIRECRAWL_API_KEY"] = prev;
  });
});
