/**
 * Headless happy-path smoke test against a running validator (localnet or devnet)
 * using the same client as the app. Assumes the program is deployed and initialized.
 *
 *   CLUSTER=localnet npx tsx scripts/smoke.ts
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import {
  configFromEnv,
  makeConnection,
  makeProgram,
  makeProvider,
  nodeWallet,
  mintTestUsdc,
  createAndFund,
  approve,
  release,
  fetchMilestone,
  fetchReceipt,
  fetchConfig,
  tokenBalance,
  resolvedMint,
  allPdas,
  explorerTx,
  usdToBase,
} from "../lib/escrow";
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
  const client = loadKeypair();
  const providerKp = Keypair.generate();
  const arbiterKp = Keypair.generate();
  const wallet = nodeWallet(client);
  const connection = makeConnection(cfg);
  await airdropIfLocal(connection, client, cfg.cluster);
  const program = makeProgram(makeProvider(cfg, wallet, connection));
  const mint = resolvedMint(cfg);
  const pdas = allPdas(cfg.programId);
  const configInfo = await connection.getAccountInfo(pdas.config);
  if (!configInfo) throw new Error("Program is not initialized. Run: npx tsx scripts/init.ts");
  const onchain = await fetchConfig(program);

  const amount = usdToBase(10);
  const fee = (amount * 500n + 5000n) / 10000n;
  const net = amount - fee;

  console.log(`cluster ${cfg.cluster}  program ${cfg.programId}`);
  const mintSig = await mintTestUsdc(program, client.publicKey, client.publicKey, amount);
  console.log(`faucet  ${mintSig}`);
  console.log(`         ${explorerTx(mintSig, cfg.cluster, cfg.rpcUrl)}`);

  const label = `smoke-${Date.now()}`;
  const milestoneId = Buffer.alloc(32);
  Buffer.from(label).copy(milestoneId);
  const slot = await connection.getSlot();
  const now = (await connection.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
  const fundSig = await createAndFund(program, client.publicKey, {
    milestoneId,
    provider: providerKp.publicKey,
    arbiter: arbiterKp.publicKey,
    amount,
    timeoutUnix: now + 3600,
  });
  console.log(`fund    ${fundSig}`);
  console.log(`         ${explorerTx(fundSig, cfg.cluster, cfg.rpcUrl)}`);
  const funded = await fetchMilestone(program, milestoneId);
  if (!funded || !("funded" in (funded.state as object))) throw new Error(`expected Funded, got ${JSON.stringify(funded?.state)}`);

  const approveSig = await approve(program, client.publicKey, milestoneId);
  console.log(`approve  ${approveSig}`);
  console.log(`         ${explorerTx(approveSig, cfg.cluster, cfg.rpcUrl)}`);

  const releaseSig = await release(program, client.publicKey, providerKp.publicKey, onchain.feeRecipient, milestoneId);
  console.log(`release  ${releaseSig}`);
  console.log(`         ${explorerTx(releaseSig, cfg.cluster, cfg.rpcUrl)}`);

  const released = await fetchMilestone(program, milestoneId);
  if (!released || !("released" in (released.state as object))) throw new Error(`expected Released, got ${JSON.stringify(released?.state)}`);
  const receipt = await fetchReceipt(program, milestoneId);
  if (!receipt) throw new Error("receipt PDA missing");
  const providerBal = await tokenBalance(connection, mint, providerKp.publicKey);
  const feeBal = await tokenBalance(connection, mint, onchain.feeRecipient);
  if (providerBal !== net) throw new Error(`provider ATA ${providerBal} != net ${net}`);
  // fee recipient may already have a balance from earlier runs; at least this fee must have arrived
  if (feeBal < fee) throw new Error(`fee ATA ${feeBal} < ${fee}`);
  const vault = allPdas(cfg.programId, milestoneId).vault!;
  const vaultAmt = await (async () => {
    try {
      const { getAccount } = await import("@solana/spl-token");
      return (await getAccount(connection, vault)).amount;
    } catch { return 0n; }
  })();
  if (vaultAmt !== 0n) throw new Error(`vault not empty: ${vaultAmt}`);

  console.log("SMOKE_OK");
  console.log(`receipt  ${receipt.holder.toBase58()} amount=${receipt.amount.toString()} fee=${receipt.fee.toString()}`);
  console.log(`provider ${providerKp.publicKey.toBase58()} +${net}`);
  console.log(`ata      ${getAssociatedTokenAddressSync(mint, providerKp.publicKey).toBase58()}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
