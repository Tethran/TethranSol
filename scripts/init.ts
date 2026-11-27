/**
 * Initialize the tethran_escrow config + mock USDC mint on a cluster.
 *
 *   CLUSTER=localnet npx tsx scripts/init.ts
 *   CLUSTER=devnet npx tsx scripts/init.ts --min-timeout 60
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { Keypair, PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { configFromEnv, allPdas, explorerTx, explorerAccount, initialize, makeConnection, makeProgram, makeProvider, nodeWallet, fetchConfig, resolvedMint } from "../lib/escrow";
import { loadRootEnv, envMap } from "./load-env";

loadRootEnv(resolve(__dirname, ".."));

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(name);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}

function loadKeypair(): Keypair {
  const p = process.env.ANCHOR_WALLET || process.env.KEYPAIR || `${homedir()}/.config/solana/id.json`;
  const raw = JSON.parse(readFileSync(p, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

async function main() {
  const clusterArg = arg("--cluster") || process.env.CLUSTER || process.env.VITE_SOLANA_CLUSTER;
  if (clusterArg) process.env.VITE_SOLANA_CLUSTER = clusterArg;
  if (clusterArg === "devnet" && !process.env.VITE_SOLANA_RPC && !process.env.SOLANA_RPC) {
    process.env.VITE_SOLANA_RPC = "https://api.devnet.solana.com";
  }
  if ((clusterArg === "localnet" || clusterArg === "localhost" || !clusterArg) && !process.env.VITE_SOLANA_RPC) {
    if (!process.env.CLUSTER || process.env.CLUSTER === "localnet") {
      process.env.VITE_SOLANA_CLUSTER = process.env.VITE_SOLANA_CLUSTER || "localnet";
      process.env.VITE_SOLANA_RPC = process.env.VITE_SOLANA_RPC || "http://127.0.0.1:8899";
    }
  }
  const minTimeout = Number(arg("--min-timeout", process.env.MIN_TIMEOUT || "1"));
  const cfg = configFromEnv(envMap());
  const kp = loadKeypair();
  const wallet = nodeWallet(kp);
  const connection = makeConnection(cfg);
  const provider = makeProvider(cfg, wallet, connection);
  const program = makeProgram(provider);

  const bal = await connection.getBalance(kp.publicKey);
  console.log(`cluster    ${cfg.cluster}`);
  console.log(`rpc        ${cfg.rpcUrl}`);
  console.log(`program    ${cfg.programId}`);
  console.log(`authority  ${kp.publicKey.toBase58()}`);
  console.log(`balance    ${bal / LAMPORTS_PER_SOL} SOL`);

  const feeRecipient = arg("--fee-recipient") ? new PublicKey(arg("--fee-recipient")!) : kp.publicKey;
  const releaser = arg("--releaser") ? new PublicKey(arg("--releaser")!) : kp.publicKey;

  const pdas = allPdas(cfg.programId);
  const mint = resolvedMint(cfg);
  const existing = await connection.getAccountInfo(pdas.config);
  if (existing) {
    const onchain = await fetchConfig(program);
    console.log("config already initialized");
    console.log(`config     ${pdas.config.toBase58()}`);
    console.log(`mint       ${onchain.mint.toBase58()}`);
    console.log(`fee to     ${onchain.feeRecipient.toBase58()}`);
    console.log(`fee bps    ${onchain.feeBps}`);
    console.log(`min tout   ${onchain.minTimeout.toString()}s`);
    return;
  }

  const sig = await initialize(program, kp.publicKey, {
    feeRecipient,
    releaser,
    feeBps: 500,
    minTimeout: Number.isFinite(minTimeout) && minTimeout > 0 ? minTimeout : 1,
  });
  console.log("initialized");
  console.log(`tx         ${sig}`);
  console.log(`explorer   ${explorerTx(sig, cfg.cluster, cfg.rpcUrl)}`);
  console.log(`config     ${explorerAccount(pdas.config.toBase58(), cfg.cluster, cfg.rpcUrl)}`);
  console.log(`mint       ${explorerAccount(mint.toBase58(), cfg.cluster, cfg.rpcUrl)}`);
  console.log(`fee to     ${feeRecipient.toBase58()}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
