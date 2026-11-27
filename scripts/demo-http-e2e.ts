/**
 * HTTP end-to-end of Demo Mode against a running local app + validator.
 * Does not print keypair secrets.
 *
 *   BASE_URL=http://localhost:3000 npx tsx scripts/demo-http-e2e.ts
 */
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { clientFromEnv, fetchMilestone, fetchReceipt, fetchReceiptsByProvider, hexToBytes, nodeWallet } from "../lib/escrow";
import { loadDemoKey } from "../lib/demo";
import { envMap, loadRootEnv } from "./load-env";

const BASE = process.env.BASE_URL || "http://localhost:3000";

function mid(): string {
  return randomBytes(32).toString("hex");
}

async function post(path: string, body: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function get(path: string): Promise<{ status: number; json: any }> {
  const res = await fetch(`${BASE}${path}`);
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

function ok(name: string, cond: boolean, detail?: unknown) {
  if (!cond) {
    console.error(`FAIL  ${name}`, detail ?? "");
    throw new Error(`FAIL: ${name}`);
  }
  console.log(`PASS  ${name}`);
}

async function action(body: Record<string, unknown>) {
  const r = await post("/api/demo/action", body);
  if (r.status !== 200 || !r.json.tx) {
    throw new Error(`${body.action} failed (${r.status}): ${r.json.error ?? JSON.stringify(r.json)}`);
  }
  return r.json as { tx: string; explorer: string; action: string; role: string };
}

async function main() {
  loadRootEnv(resolve(__dirname, ".."));
  const status = await get("/api/demo/status");
  ok("GET /api/demo/status enabled", status.status === 200 && status.json.enabled === true, status.json);
  ok("demo identities present", Boolean(status.json.identities?.client && status.json.identities?.provider && status.json.identities?.arbiter));
  ok("demo client has test USDC", Number(status.json.balances?.clientUsdc) >= 100, status.json.balances);

  const listings = await get("/api/market/listings");
  ok("GET /api/market/listings", listings.status === 200 && Array.isArray(listings.json.listings) && listings.json.listings.length >= 1);
  ok("seed listings marked demo", listings.json.listings.every((l: { demo?: boolean }) => l.demo === true) || listings.json.listings.some((l: { demo?: boolean }) => l.demo === true));

  const happyId = mid();
  console.log(`happy milestone  ${happyId}`);

  const check = await post("/api/delivery/check", {
    milestoneId: happyId,
    title: "Logo design",
    criteria: "Three distinct concepts; One concept refined with source files; A GitHub repo or live preview is shared",
    githubUrl: "https://github.com/solana-foundation/solana-web3.js",
    notes: "HTTP demo delivery",
  });
  ok("delivery check (AI fallback)", check.status === 200 && typeof check.json.hash === "string" && check.json.hash.length === 64, check.json);
  ok("delivery check marked unavailable/fallback", check.json.outcome === "unavailable" || check.json.agentMode === "unavailable" || check.json.agentMode === "fallback", { outcome: check.json.outcome, agentMode: check.json.agentMode });
  const verdictHash = check.json.hash as string;

  const fund = await action({ action: "fund", milestoneId: happyId, amountUsd: 100 });
  ok("fund", Boolean(fund.tx));
  const submit = await action({ action: "submit", milestoneId: happyId, verdictHash });
  ok("submit delivery", Boolean(submit.tx));
  const approve = await action({ action: "approve", milestoneId: happyId });
  ok("approve", Boolean(approve.tx));
  const release = await action({ action: "release", milestoneId: happyId });
  ok("release", Boolean(release.tx));
  const cashout = await action({ action: "cashout", role: "provider", amountUsd: 95, memo: "tethran:payout:http-demo" });
  ok("sandbox cash-out", Boolean(cashout.tx));

  const env = envMap();
  const provider = loadDemoKey("provider");
  if (!provider) throw new Error("demo provider key missing");
  const { program } = clientFromEnv(env, nodeWallet(provider));
  const rec = await fetchReceipt(program, hexToBytes(happyId));
  ok("receipt PDA exists after release", rec != null);
  ok("receipt amount 100 USDC", rec != null && rec.amount.toString() === "100000000", rec?.amount?.toString());
  ok("receipt copies verdict hash", rec != null && Buffer.from(rec.verdictHash).toString("hex") === verdictHash, rec ? Buffer.from(rec.verdictHash).toString("hex") : "none");
  ok("receipt not disputed", rec != null && rec.disputed === false);

  const receipts = await fetchReceiptsByProvider(program, provider.publicKey);
  ok("provider has at least one receipt for /u/:wallet", receipts.length >= 1, receipts.length);

  // Dispute path
  const disputeId = mid();
  console.log(`dispute milestone  ${disputeId}`);
  const check2 = await post("/api/delivery/check", {
    milestoneId: disputeId,
    title: "Dispute sample",
    criteria: "Source files delivered",
    notes: "HTTP dispute delivery",
  });
  ok("dispute delivery check", check2.status === 200 && check2.json.hash);
  await action({ action: "fund", milestoneId: disputeId, amountUsd: 20 });
  ok("dispute fund", true);
  await action({ action: "submit", milestoneId: disputeId, verdictHash: check2.json.hash });
  ok("dispute submit", true);
  await action({ action: "dispute", role: "client", milestoneId: disputeId });
  ok("open dispute", true);
  const arbiterVote = await action({ action: "vote", role: "arbiter", milestoneId: disputeId, releaseToProvider: true });
  ok("arbiter vote release", Boolean(arbiterVote.tx));
  const clientVote = await action({ action: "vote", role: "client", milestoneId: disputeId, releaseToProvider: true });
  ok("client vote release (2-of-3)", Boolean(clientVote.tx));
  const acc = await fetchMilestone(program, hexToBytes(disputeId));
  const state = acc?.state && typeof acc.state === "object" ? Object.keys(acc.state)[0] : String(acc?.state);
  ok("dispute settled to Approved or similar", Boolean(acc) && /approved|Approved|Released/i.test(String(JSON.stringify(acc?.state))), state);
  const rel2 = await action({ action: "release", milestoneId: disputeId });
  ok("release after dispute decision", Boolean(rel2.tx));
  const rec2 = await fetchReceipt(program, hexToBytes(disputeId));
  ok("disputed receipt flagged", rec2 != null && rec2.disputed === true, rec2);

  const after = await get("/api/demo/status");
  console.log("balances after", after.json.balances);
  console.log("HTTP demo e2e passed");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
