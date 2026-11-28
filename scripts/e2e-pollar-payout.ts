/**
 * Pays a real Pollar wallet. A fresh client funds an escrow whose freelancer address is a Pollar embedded wallet
 * (get it by signing in with Pollar on the Wallet page), approves it, and releases. The Pollar wallet then holds the
 * net payout in Tethran test USDC. Delivery is skipped on purpose: submit_delivery needs the freelancer's signature,
 * and a client may approve without one.
 *
 *   POLLAR_WALLET=<address> CLUSTER=devnet npx tsx scripts/e2e-pollar-payout.ts
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { approve, configFromEnv, createAndFund, explorerTx, fetchConfig, makeConnection, makeProgram, makeProvider, mintTestUsdc, nodeWallet, release, resolvedMint, tokenBalance, usdToBase } from "../lib/escrow";
import { envMap, loadRootEnv } from "./load-env";

loadRootEnv();
process.env.VITE_SOLANA_CLUSTER = process.env.CLUSTER || "devnet";
const cfg = configFromEnv(envMap());
const connection = makeConnection(cfg);
const mint = resolvedMint(cfg);

async function main() {
  const pollar = new PublicKey(process.env.POLLAR_WALLET ?? "");
  const deployer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(`${homedir()}/.config/solana/id.json`, "utf8"))));
  const client = Keypair.generate();
  await sendAndConfirmTransaction(connection, new Transaction().add(SystemProgram.transfer({ fromPubkey: deployer.publicKey, toPubkey: client.publicKey, lamports: 0.05 * LAMPORTS_PER_SOL })), [deployer]);
  const program = makeProgram(makeProvider(cfg, nodeWallet(client), connection));
  const onchain = await fetchConfig(program);
  const before = await tokenBalance(connection, mint, pollar);
  const amount = usdToBase(20);
  const id = Array.from(randomBytes(32));
  await mintTestUsdc(program, client.publicKey, client.publicKey, amount);
  const fund = await createAndFund(program, client.publicKey, { milestoneId: id, provider: pollar, arbiter: Keypair.generate().publicKey, amount, timeoutUnix: Math.floor(Date.now() / 1000) + 3600 });
  const appr = await approve(program, client.publicKey, id);
  const rel = await release(program, client.publicKey, pollar, onchain.feeRecipient, id);
  const after = await tokenBalance(connection, mint, pollar);
  console.log(`pollar wallet ${pollar.toBase58()} test-USDC ${before} -> ${after} (expected +19000000)`);
  if (after - before !== 19_000_000n) throw new Error("unexpected payout");
  for (const [k, v] of Object.entries({ fund, approve: appr, release: rel })) console.log(k.padEnd(8), v, "\n        ", explorerTx(v, cfg.cluster, cfg.rpcUrl));
  console.log("POLLAR_PAYOUT_OK");
}
main().catch((e) => { console.error(e); process.exit(1); });
