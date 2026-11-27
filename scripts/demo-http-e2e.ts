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

const SAMPLE = {
  title: "Library documentation",
  criteria: "A public GitHub repository is shared; The README describes the project and how to install or use it; A live documentation or project website is reachable and refers to the same project",
  githubUrl: "https://github.com/expressjs/express",
  liveUrl: "https://expressjs.com",
  notes: "Delivery: public Express repo and the official docs site.",
};

function verdictBrief(v: any) {
  return {
    statusOk: true,
    agentMode: v?.agentMode,
    outcome: v?.outcome,
    confidence: v?.confidence,
    hash: v?.hash,
    provider: v?.provider,
    model: v?.model,
    summary: v?.summary,
    checks: (v?.checks ?? []).map((c: any) => ({ criterion: c.criterion, status: c.status, reason: c.reason })),
    sources: (v?.sources ?? []).map((s: any) => ({ kind: s.kind, url: s.url, fetchedVia: s.fetchedVia ?? null, error: s.error ?? null })),
  };
}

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

  const check = await post("/api/delivery/check", { milestoneId: happyId, ...SAMPLE });
  const brief = verdictBrief(check.json);
  console.log("happy verdict", brief);
  ok("delivery check (live Groq)", check.status === 200 && typeof check.json.hash === "string" && check.json.hash.length === 64, brief);
  ok("delivery check is a live model verdict", check.json.agentMode === "live" && check.json.provider === "groq", brief);
  ok("verdict has per-criterion reasons", Array.isArray(check.json.checks) && check.json.checks.length >= 3 && check.json.checks.every((c: any) => String(c.reason ?? "").trim().length > 0), brief.checks);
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
  const funded = await fetchMilestone(program, hexToBytes(happyId));
  ok(
    "submit_delivery stored the verdict hash on-chain",
    Boolean(funded?.verdictHash) && Buffer.from(funded!.verdictHash).toString("hex") === verdictHash,
    funded ? Buffer.from(funded.verdictHash).toString("hex") : "none",
  );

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
  const check2 = await post("/api/delivery/check", { milestoneId: disputeId, ...SAMPLE, notes: "Dispute-path delivery of the same public docs." });
  const brief2 = verdictBrief(check2.json);
  console.log("dispute verdict", brief2);
  ok("dispute delivery check is live", check2.status === 200 && check2.json.agentMode === "live" && check2.json.hash, brief2);
  ok("dispute verdict is a high-confidence pass or fail", (check2.json.outcome === "pass" || check2.json.outcome === "fail") && Number(check2.json.confidence) >= 0.7, brief2);
  await action({ action: "fund", milestoneId: disputeId, amountUsd: 20 });
  ok("dispute fund", true);
  await action({ action: "submit", milestoneId: disputeId, verdictHash: check2.json.hash });
  ok("dispute submit", true);
  await action({ action: "dispute", role: "client", milestoneId: disputeId });
  ok("open dispute", true);
  const aiVote = await post("/api/delivery/arbitrate", { milestoneId: disputeId });
  console.log("AI arbiter", { status: aiVote.status, tx: aiVote.json.tx, outcome: aiVote.json.outcome, confidence: aiVote.json.confidence, releaseToProvider: aiVote.json.releaseToProvider, error: aiVote.json.error });
  ok("AI arbiter cast a vote", aiVote.status === 200 && Boolean(aiVote.json.tx), aiVote.json);
  const releaseToProvider = Boolean(aiVote.json.releaseToProvider);
  const clientVote = await action({ action: "vote", role: "client", milestoneId: disputeId, releaseToProvider });
  ok("client vote agrees with the AI (2-of-3)", Boolean(clientVote.tx));
  const acc = await fetchMilestone(program, hexToBytes(disputeId));
  const state = acc?.state && typeof acc.state === "object" ? Object.keys(acc.state)[0] : String(acc?.state);
  const settled = /approved|Approved|Released|refunded|Refunded/i.test(String(JSON.stringify(acc?.state)));
  ok("dispute settled after AI + client votes", Boolean(acc) && settled, state);
  if (releaseToProvider) {
    const rel2 = await action({ action: "release", milestoneId: disputeId });
    ok("release after dispute decision", Boolean(rel2.tx));
  } else {
    const rf = await action({ action: "refund", milestoneId: disputeId });
    ok("refund after dispute decision", Boolean(rf.tx));
  }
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
