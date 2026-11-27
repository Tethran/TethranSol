/**
 * Headless test: the Solana Action POST builds a valid create_and_fund
 * transaction, which we sign and send on a running local (or given) validator.
 *
 *   CLUSTER=localnet npx tsx scripts/test-action.ts
 *
 * Assumes the program is deployed and initialized (scripts/local-smoke.sh).
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { Keypair, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  configFromEnv,
  makeConnection,
  makeProgram,
  makeProvider,
  nodeWallet,
  mintTestUsdc,
  fetchMilestone,
  usdToBase,
} from "../lib/escrow";
import { buildPayActionUrl, handlePayAction, milestoneIdFromHex } from "../lib/actions";
import { loadRootEnv, envMap } from "./load-env";

loadRootEnv(resolve(__dirname, ".."));

function loadKeypair(): Keypair {
  const p = process.env.ANCHOR_WALLET || process.env.KEYPAIR || `${homedir()}/.config/solana/id.json`;
  const raw = JSON.parse(readFileSync(p, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

async function airdropIfLocal(connection: ReturnType<typeof makeConnection>, kp: Keypair, cluster: string) {
  if (cluster !== "localnet") return;
  const bal = await connection.getBalance(kp.publicKey);
  if (bal >= LAMPORTS_PER_SOL) return;
  const sig = await connection.requestAirdrop(kp.publicKey, 2 * LAMPORTS_PER_SOL);
  const latest = await connection.getLatestBlockhash();
  await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
}

async function main() {
  const clusterArg = process.env.CLUSTER || process.env.VITE_SOLANA_CLUSTER || "localnet";
  process.env.VITE_SOLANA_CLUSTER = clusterArg === "localhost" ? "localnet" : clusterArg;
  if (process.env.VITE_SOLANA_CLUSTER === "localnet" && !process.env.VITE_SOLANA_RPC) {
    process.env.VITE_SOLANA_RPC = "http://127.0.0.1:8899";
  }
  const cfg = configFromEnv(envMap());
  const payer = loadKeypair();
  const providerKp = Keypair.generate();
  const arbiterKp = Keypair.generate();
  const connection = makeConnection(cfg);
  await airdropIfLocal(connection, payer, cfg.cluster);
  const program = makeProgram(makeProvider(cfg, nodeWallet(payer), connection));

  const amount = usdToBase(5);
  await mintTestUsdc(program, payer.publicKey, payer.publicKey, amount);

  const milestoneId = new Uint8Array(32);
  for (let i = 0; i < 32; i++) milestoneId[i] = Math.floor(Math.random() * 256);
  const actionUrl = buildPayActionUrl("http://127.0.0.1:3000", {
    milestoneId,
    amountBase: amount,
    provider: providerKp.publicKey.toBase58(),
    arbiter: arbiterKp.publicKey.toBase58(),
    timeoutUnix: Math.floor(Date.now() / 1000) + 7 * 24 * 3600,
    title: "Action smoke",
    client: payer.publicKey.toBase58(),
  });
  console.log(`action   ${actionUrl}`);

  const getRes = await handlePayAction(new Request(actionUrl, { method: "GET" }), envMap());
  const getBody = await getRes.json() as { title?: string; label?: string; disabled?: boolean; error?: { message: string } };
  if (!getRes.ok) throw new Error(`GET ${getRes.status}: ${JSON.stringify(getBody)}`);
  if (getBody.disabled) throw new Error("GET unexpectedly disabled a new milestone");
  console.log(`GET      ${getRes.status}  ${getBody.title}  /  ${getBody.label}`);

  const postRes = await handlePayAction(
    new Request(actionUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ account: payer.publicKey.toBase58() }),
    }),
    envMap(),
  );
  const postBody = await postRes.json() as { transaction?: string; message?: string; error?: { message: string } };
  if (!postRes.ok || !postBody.transaction) {
    throw new Error(`POST ${postRes.status}: ${JSON.stringify(postBody)}`);
  }
  console.log(`POST     ${postRes.status}  ${postBody.message}`);

  const tx = Transaction.from(Buffer.from(postBody.transaction, "base64"));
  if (!tx.feePayer?.equals(payer.publicKey)) throw new Error("fee payer is not the Action account");
  if (!tx.recentBlockhash) throw new Error("transaction is missing a recent blockhash");
  tx.partialSign(payer);
  const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  const latest = await connection.getLatestBlockhash();
  await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
  console.log(`sent     ${sig}`);

  const acc = await fetchMilestone(program, Array.from(milestoneId));
  if (!acc) throw new Error("milestone was not created");
  const state = acc.state as object;
  if (!("funded" in state)) throw new Error(`expected Funded, got ${JSON.stringify(acc.state)}`);
  const onchainId = milestoneIdFromHex(actionUrl.split("id=")[1]!.split("&")[0]!);
  if (onchainId.length !== 32) throw new Error("id parse failed");
  console.log("ACTION_OK");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
