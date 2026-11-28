/**
 * Two fresh wallets, no shared state: a client and a freelancer (plus a third arbiter wallet) run the whole escrow
 * on devnet with CUSTOM amounts. Path 1: create+fund -> deliver -> approve -> release. Path 2: create+fund ->
 * dispute -> 2-of-3 vote (settles and refunds). SOL for fees is sent from the deployer wallet. Writes the signatures to stdout.
 *
 *   CLUSTER=devnet npx tsx scripts/e2e-two-wallets.ts
 */
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Keypair, LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  approve, castDecision, configFromEnv, createAndFund, dispute, explorerTx, fetchConfig, fetchMilestone, fetchReceipt, makeConnection,
  makeProgram, makeProvider, mintTestUsdc, nodeWallet, release, resolvedMint, submitDelivery, tokenBalance, usdToBase,
} from "../lib/escrow";
import { envMap, loadRootEnv } from "./load-env";

loadRootEnv();
process.env.VITE_SOLANA_CLUSTER = process.env.CLUSTER || "devnet";
const cfg = configFromEnv(envMap());
const connection = makeConnection(cfg);
const mint = resolvedMint(cfg);
const deployer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.ANCHOR_WALLET || `${homedir()}/.config/solana/id.json`, "utf8"))));
const as = (kp: Keypair) => makeProgram(makeProvider(cfg, nodeWallet(kp), connection));
const state = (a: { state: unknown } | null) => (a ? Object.keys(a.state as object)[0] : "missing");
const out: Record<string, string> = {};

async function giveSol(to: Keypair, sol: number) {
  await sendAndConfirmTransaction(connection, new Transaction().add(SystemProgram.transfer({ fromPubkey: deployer.publicKey, toPubkey: to.publicKey, lamports: sol * LAMPORTS_PER_SOL })), [deployer]);
}
const assert = (cond: boolean, msg: string) => { if (!cond) throw new Error(`ASSERT: ${msg}`); };

async function main() {
  const client = Keypair.generate(), freelancer = Keypair.generate(), arbiter = Keypair.generate();
  console.log(`cluster ${cfg.cluster}  program ${String(cfg.programId)}`);
  console.log(`client ${client.publicKey.toBase58()}\nfreelancer ${freelancer.publicKey.toBase58()}\narbiter ${arbiter.publicKey.toBase58()}`);
  for (const k of [client, freelancer, arbiter]) await giveSol(k, 0.1);
  const cp = as(client), fp = as(freelancer), ap = as(arbiter);
  const onchain = await fetchConfig(cp);
  const now = Math.floor(Date.now() / 1000);

  // Custom, non-round funding: the client mints exactly what it wants and funds an arbitrary amount.
  out.mint = await mintTestUsdc(cp, client.publicKey, client.publicKey, usdToBase(237.5));
  assert((await tokenBalance(connection, mint, client.publicKey)) === usdToBase(237.5), "client holds 237.5");

  // Path 1: happy path, 12.34 test USDC
  const id1 = Array.from(randomBytes(32));
  const amt1 = usdToBase(12.34);
  out.fund1 = await createAndFund(cp, client.publicKey, { milestoneId: id1, provider: freelancer.publicKey, arbiter: arbiter.publicKey, amount: amt1, timeoutUnix: now + 3600 });
  assert(state(await fetchMilestone(fp, id1)) === "funded", "milestone funded (read by the freelancer's own client)");
  const verdictHash = createHash("sha256").update("delivery evidence for " + Buffer.from(id1).toString("hex")).digest();
  out.deliver1 = await submitDelivery(fp, freelancer.publicKey, id1, verdictHash, [freelancer]);
  out.approve1 = await approve(cp, client.publicKey, id1);
  out.release1 = await release(ap, arbiter.publicKey, freelancer.publicKey, onchain.feeRecipient, id1); // anyone may crank
  assert(state(await fetchMilestone(cp, id1)) === "released", "released");
  const fee1 = (amt1 * 500n + 5000n) / 10000n;
  assert((await tokenBalance(connection, mint, freelancer.publicKey)) === amt1 - fee1, "freelancer got net 95%");
  assert(!!(await fetchReceipt(cp, id1)), "receipt PDA written");

  // Path 2: dispute then refund, 3.21 test USDC
  const id2 = Array.from(randomBytes(32));
  const amt2 = usdToBase(3.21);
  const before = await tokenBalance(connection, mint, client.publicKey);
  out.fund2 = await createAndFund(cp, client.publicKey, { milestoneId: id2, provider: freelancer.publicKey, arbiter: arbiter.publicKey, amount: amt2, timeoutUnix: now + 3600 });
  out.deliver2 = await submitDelivery(fp, freelancer.publicKey, id2, verdictHash, [freelancer]);
  out.dispute2 = await dispute(cp, client.publicKey, id2);
  out.voteClient2 = await castDecision(cp, client.publicKey, client.publicKey, id2, false);
  out.voteArbiter2 = await castDecision(ap, arbiter.publicKey, client.publicKey, id2, false);
  // the second matching vote settles on-chain by itself: the escrow refunds the funder in the same transaction
  assert(state(await fetchMilestone(cp, id2)) === "refunded", "refunded after 2-of-3");
  assert((await tokenBalance(connection, mint, client.publicKey)) === before, "client refunded in full");

  console.log("E2E_TWO_WALLETS_OK");
  for (const [k, v] of Object.entries(out)) console.log(`${k.padEnd(12)} ${v}\n             ${explorerTx(v, cfg.cluster, cfg.rpcUrl)}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
