/**
 * Rotate the public Demo Mode client/provider (keep the AI/demo arbiter),
 * move the old pair to keys/e2e-*.json, fund everyone, and seed a short
 * curated receipt history on the new provider. Never prints secrets.
 *
 *   VITE_SOLANA_CLUSTER=devnet npx tsx scripts/rotate-public-demo.ts
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  approve,
  clientFromEnv,
  createAndFund,
  dispute,
  fetchConfig,
  fetchReceiptsByProvider,
  mintTestUsdc,
  nodeWallet,
  release,
  tokenBalance,
  usdToBase,
  castDecision,
} from "../lib/escrow";
import { loadRootEnv } from "./load-env";

loadRootEnv(resolve(__dirname, ".."));
process.env.VITE_SOLANA_CLUSTER = process.env.VITE_SOLANA_CLUSTER || process.env.CLUSTER || "devnet";
if (process.env.VITE_SOLANA_CLUSTER === "devnet" && !process.env.VITE_SOLANA_RPC && !process.env.SOLANA_RPC) {
  process.env.VITE_SOLANA_RPC = "https://api.devnet.solana.com";
}

const ROOT = resolve(__dirname, "..");
const FILES = {
  client: resolve(ROOT, "keys/demo-client.json"),
  provider: resolve(ROOT, "keys/demo-provider.json"),
  arbiter: resolve(ROOT, "keys/demo-arbiter.json"),
  e2eClient: resolve(ROOT, "keys/e2e-client.json"),
  e2eProvider: resolve(ROOT, "keys/e2e-provider.json"),
  e2eArbiter: resolve(ROOT, "keys/e2e-arbiter.json"),
  titles: resolve(ROOT, "lib/demo/receipt-titles.json"),
};

const JOBS: { title: string; amountUsd: number; dispute?: boolean }[] = [
  { title: "Brand guidelines refresh", amountUsd: 400 },
  { title: "Marketing site copy", amountUsd: 250 },
  { title: "Mobile app user flows", amountUsd: 180 },
  { title: "Library documentation", amountUsd: 100, dispute: true },
];

function readKp(path: string): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8")) as number[]));
}
function writeKp(path: string, kp: Keypair) {
  mkdirSync(resolve(ROOT, "keys"), { recursive: true });
  writeFileSync(path, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
}
function mid(): number[] {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b);
}
function hex(bytes: number[]) {
  return Buffer.from(bytes).toString("hex");
}

async function transferSol(connection: any, from: Keypair, to: PublicKey, sol: number, label: string) {
  const target = Math.floor(sol * LAMPORTS_PER_SOL);
  const bal = await connection.getBalance(to);
  if (bal >= target) {
    console.log(`${label} already has ${(bal / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
    return;
  }
  const need = target - bal;
  const fromBal = await connection.getBalance(from.publicKey);
  if (fromBal < need + 50_000_000) {
    console.warn(`skip SOL to ${label}: source only has ${(fromBal / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
    return;
  }
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: to, lamports: need }));
  const sig = await sendAndConfirmTransaction(connection, tx, [from], { commitment: "confirmed" });
  console.log(`transferred ${(need / LAMPORTS_PER_SOL).toFixed(4)} SOL to ${label}  ${sig.slice(0, 8)}…`);
}

async function ensureUsdc(program: any, payer: Keypair, recipient: PublicKey, usd: number, label: string) {
  const { connection, mint } = clientFromEnv(process.env as any, nodeWallet(payer));
  const have = Number(await tokenBalance(connection, mint, recipient)) / 1_000_000;
  if (have >= usd) {
    console.log(`${label} already has ${have} test USDC`);
    return;
  }
  const funded = clientFromEnv(process.env as any, nodeWallet(payer));
  const sig = await mintTestUsdc(funded.program, payer.publicKey, recipient, usdToBase(Math.max(usd - have, 100)));
  console.log(`minted test USDC to ${label}  ${sig.slice(0, 8)}…`);
}

async function logBal(connection: any, mint: PublicKey, kp: Keypair, label: string) {
  const sol = (await connection.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
  const usdc = Number(await tokenBalance(connection, mint, kp.publicKey)) / 1_000_000;
  console.log(`${label.padEnd(14)} ${kp.publicKey.toBase58()}  ${sol.toFixed(4)} SOL  ${usdc} USDC`);
}

async function main() {
  if (!existsSync(FILES.client) || !existsSync(FILES.provider) || !existsSync(FILES.arbiter)) {
    throw new Error("keys/demo-*.json missing; run npm run demo:init first");
  }
  const oldClient = readKp(FILES.client);
  const oldProvider = readKp(FILES.provider);
  const arbiter = readKp(FILES.arbiter);

  if (!existsSync(FILES.e2eClient)) {
    writeKp(FILES.e2eClient, oldClient);
    console.log("archived previous public client  → keys/e2e-client.json");
  }
  if (!existsSync(FILES.e2eProvider)) {
    writeKp(FILES.e2eProvider, oldProvider);
    console.log("archived previous public provider → keys/e2e-provider.json");
  }
  if (!existsSync(FILES.e2eArbiter)) {
    writeKp(FILES.e2eArbiter, arbiter);
    console.log("copied arbiter (same as AI arbiter) → keys/e2e-arbiter.json");
  }

  const existingTitles = existsSync(FILES.titles) ? JSON.parse(readFileSync(FILES.titles, "utf8") || "{}") : {};
  const alreadySeeded = existingTitles && Object.keys(existingTitles).length > 0
    && readFileSync(FILES.client, "utf8") !== JSON.stringify(Array.from(oldClient.secretKey))
    && existsSync(FILES.e2eClient);

  // Only generate new public keys if we have archived the old ones and the
  // public files are still the old wallets (pubkeys match e2e).
  const e2eClient = readKp(FILES.e2eClient);
  const e2eProvider = readKp(FILES.e2eProvider);
  let client: Keypair;
  let provider: Keypair;
  if (oldClient.publicKey.equals(e2eClient.publicKey)) {
    client = Keypair.generate();
    writeKp(FILES.client, client);
    console.log("wrote new public demo client");
  } else {
    client = oldClient;
    console.log("reusing existing public demo client");
  }
  if (oldProvider.publicKey.equals(e2eProvider.publicKey)) {
    provider = Keypair.generate();
    writeKp(FILES.provider, provider);
    console.log("wrote new public demo provider");
  } else {
    provider = oldProvider;
    console.log("reusing existing public demo provider");
  }

  process.env.DEMO_CLIENT_KEYPAIR = FILES.client;
  process.env.DEMO_PROVIDER_KEYPAIR = FILES.provider;
  process.env.DEMO_ARBITER_KEYPAIR = FILES.arbiter;

  const session = clientFromEnv(process.env as any, nodeWallet(client));
  const { connection, program, mint } = session;

  // Fund new public wallets from the archived (e2e) client, which already holds SOL.
  await transferSol(connection, e2eClient, client.publicKey, 0.4, "public client");
  await transferSol(connection, e2eClient, provider.publicKey, 0.25, "public provider");
  await ensureUsdc(program, client, client.publicKey, 3000, "public client");
  await ensureUsdc(program, client, provider.publicKey, 200, "public provider");
  // Top up e2e wallets so future HTTP e2e can sign locally.
  await ensureUsdc(program, e2eClient, e2eClient.publicKey, 2000, "e2e client");
  await ensureUsdc(program, e2eClient, e2eProvider.publicKey, 200, "e2e provider");

  const titles: Record<string, string> = { ...existingTitles };
  const recs = await fetchReceiptsByProvider(program, provider.publicKey);
  const seededCount = recs.length;
  console.log(`provider already has ${seededCount} receipt(s)`);

  if (seededCount < JOBS.length) {
    const timeoutUnix = Math.floor(Date.now() / 1000) + 60 * 24 * 3600;
    for (const job of JOBS) {
      if (Object.values(titles).includes(job.title) && seededCount > 0) {
        console.log(`skip already-titled job: ${job.title}`);
        continue;
      }
      const id = mid();
      const amount = usdToBase(job.amountUsd);
      console.log(`seed ${job.title}  $${job.amountUsd}${job.dispute ? " (disputed)" : ""}`);
      await createAndFund(program, client.publicKey, {
        milestoneId: id,
        provider: provider.publicKey,
        arbiter: arbiter.publicKey,
        amount,
        timeoutUnix,
      });
      if (job.dispute) {
        const asProvider = clientFromEnv(process.env as any, nodeWallet(provider));
        await dispute(asProvider.program, provider.publicKey, id, [provider]);
        // 2-of-3: arbiter + client both vote to release
        const asArbiter = clientFromEnv(process.env as any, nodeWallet(arbiter));
        await castDecision(asArbiter.program, arbiter.publicKey, client.publicKey, id, true, [arbiter]);
        await castDecision(program, client.publicKey, client.publicKey, id, true, [client]);
      } else {
        await approve(program, client.publicKey, id);
      }
      const onchain = await fetchConfig(program);
      await release(program, client.publicKey, provider.publicKey, onchain.feeRecipient, id);
      titles[hex(id)] = job.title;
    }
    writeFileSync(FILES.titles, JSON.stringify(titles, null, 2) + "\n");
    console.log("wrote lib/demo/receipt-titles.json");
  } else {
    writeFileSync(FILES.titles, JSON.stringify(titles, null, 2) + "\n");
    console.log("seed history already in place");
  }

  const finalRecs = await fetchReceiptsByProvider(program, provider.publicKey);
  let earned = 0, disputes = 0, onTime = 0;
  for (const r of finalRecs) {
    const amount = Number(r.account.amount.toString()) / 1_000_000;
    const fee = Number(r.account.fee.toString()) / 1_000_000;
    earned += amount - fee;
    if (r.account.disputed) disputes++;
    if (r.account.onTime) onTime++;
  }
  console.log("");
  console.log("public demo identities:");
  await logBal(connection, mint, client, "client");
  await logBal(connection, mint, provider, "provider");
  await logBal(connection, mint, arbiter, "arbiter");
  console.log(`reputation  jobs=${finalRecs.length}  earned=$${earned.toFixed(2)}  onTime=${onTime}  disputed=${disputes}`);
  console.log("e2e identities (for scripts/demo-http-e2e.ts):");
  await logBal(connection, mint, e2eClient, "e2e client");
  await logBal(connection, mint, e2eProvider, "e2e provider");
  console.log("");
  console.log("Update Vercel DEMO_CLIENT_SECRET and DEMO_PROVIDER_SECRET from the new keys/demo-*.json files (do not print them). DEMO_ARBITER_SECRET is unchanged.");
  console.log("Add to repo-root .env if missing:");
  console.log("E2E_CLIENT_KEYPAIR=keys/e2e-client.json");
  console.log("E2E_PROVIDER_KEYPAIR=keys/e2e-provider.json");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
