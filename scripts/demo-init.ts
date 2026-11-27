/**
 * Create (or reuse) server-held demo keypairs and fund them with SOL + test USDC.
 *
 *   CLUSTER=localnet npx tsx scripts/demo-init.ts
 *   CLUSTER=devnet   npx tsx scripts/demo-init.ts
 *
 * Writes keys/demo-{client,provider,arbiter}.json (gitignored). Never prints secrets.
 * On localnet, SOL comes from the faucet. On devnet (and if airdrop fails), SOL is
 * transferred from the deployer, leaving DEMO_AUTHORITY_RESERVE_SOL (default 2).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction, type Connection } from "@solana/web3.js";
import {
  clientFromEnv,
  explorerAccount,
  fetchConfig,
  initialize,
  mintTestUsdc,
  nodeWallet,
  tokenBalance,
} from "../lib/escrow";
import { envMap, loadRootEnv } from "./load-env";

loadRootEnv(resolve(__dirname, ".."));

const ROOT = resolve(__dirname, "..");
const FILES = {
  client: resolve(ROOT, "keys/demo-client.json"),
  provider: resolve(ROOT, "keys/demo-provider.json"),
  arbiter: resolve(ROOT, "keys/demo-arbiter.json"),
} as const;

function loadOrCreate(path: string): Keypair {
  if (existsSync(path)) {
    const raw = JSON.parse(readFileSync(path, "utf8")) as number[];
    return Keypair.fromSecretKey(Uint8Array.from(raw));
  }
  const kp = Keypair.generate();
  mkdirSync(resolve(ROOT, "keys"), { recursive: true });
  writeFileSync(path, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

function authority(): Keypair {
  const p = process.env.ANCHOR_WALLET || process.env.KEYPAIR || `${homedir()}/.config/solana/id.json`;
  const raw = JSON.parse(readFileSync(p, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

function fundSolTarget(): number {
  const raw = Number(process.env["DEMO_FUND_SOL"] ?? "");
  if (Number.isFinite(raw) && raw > 0) return raw;
  const cluster = (process.env["VITE_SOLANA_CLUSTER"] ?? process.env["CLUSTER"] ?? "localnet").trim();
  return cluster === "localnet" ? 2 : 0.2;
}

function authorityReserveLamports(): number {
  const raw = Number(process.env["DEMO_AUTHORITY_RESERVE_SOL"] ?? "2");
  const sol = Number.isFinite(raw) && raw >= 0 ? raw : 2;
  return Math.floor(sol * LAMPORTS_PER_SOL);
}

async function airdrop(connection: Connection, pk: PublicKey, sol: number) {
  const lamports = Math.floor(sol * LAMPORTS_PER_SOL);
  const bal = await connection.getBalance(pk);
  if (bal >= lamports) return;
  const sig = await connection.requestAirdrop(pk, lamports);
  const latest = await connection.getLatestBlockhash();
  await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
}

async function transferSol(connection: Connection, from: Keypair, to: PublicKey, sol: number, label: string) {
  const target = Math.floor(sol * LAMPORTS_PER_SOL);
  const bal = await connection.getBalance(to);
  if (bal >= target) {
    console.log(`${label} already has ${(bal / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
    return;
  }
  let need = target - bal;
  const fromBal = await connection.getBalance(from.publicKey);
  const reserve = authorityReserveLamports();
  const available = fromBal - reserve;
  if (available < need) {
    if (available < 50_000_000) {
      console.warn(`skip SOL transfer to ${label}: authority reserve ${reserve / LAMPORTS_PER_SOL} SOL would be breached`);
      return;
    }
    need = available;
    console.warn(`funding ${label} with ${(need / LAMPORTS_PER_SOL).toFixed(4)} SOL to keep the deployer reserve`);
  }
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: to, lamports: need }));
  const sig = await sendAndConfirmTransaction(connection, tx, [from], { commitment: "confirmed" });
  console.log(`transferred ${(need / LAMPORTS_PER_SOL).toFixed(4)} SOL to ${label}  ${sig}`);
}

async function ensureSol(connection: Connection, auth: Keypair, pk: PublicKey, sol: number, label: string, cluster: string) {
  const bal = await connection.getBalance(pk);
  if (bal >= Math.floor(sol * LAMPORTS_PER_SOL)) {
    console.log(`${label} already has ${(bal / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
    return;
  }
  if (cluster === "localnet") {
    try {
      await airdrop(connection, pk, sol);
      return;
    } catch (e) {
      console.warn(`airdrop ${label} failed: ${(e as Error).message}; transferring from the deployer instead`);
    }
  }
  await transferSol(connection, auth, pk, sol, label);
}

async function main() {
  if (process.argv.includes("--cluster") && process.argv[process.argv.indexOf("--cluster") + 1]) {
    process.env.VITE_SOLANA_CLUSTER = process.argv[process.argv.indexOf("--cluster") + 1];
  } else if (process.env.CLUSTER) {
    process.env.VITE_SOLANA_CLUSTER = process.env.CLUSTER;
  }
  process.env.VITE_SOLANA_CLUSTER = process.env.VITE_SOLANA_CLUSTER || "localnet";
  if (process.env.VITE_SOLANA_CLUSTER === "localnet" && !process.env.VITE_SOLANA_RPC && !process.env.SOLANA_RPC) {
    process.env.VITE_SOLANA_RPC = "http://127.0.0.1:8899";
  }
  if (process.env.VITE_SOLANA_CLUSTER === "devnet" && !process.env.VITE_SOLANA_RPC && !process.env.SOLANA_RPC) {
    process.env.VITE_SOLANA_RPC = "https://api.devnet.solana.com";
  }

  const client = loadOrCreate(FILES.client);
  const provider = loadOrCreate(FILES.provider);
  const arbiter = loadOrCreate(FILES.arbiter);
  const auth = authority();
  const env = envMap();
  env.DEMO_CLIENT_KEYPAIR = FILES.client;
  env.DEMO_PROVIDER_KEYPAIR = FILES.provider;
  env.DEMO_ARBITER_KEYPAIR = FILES.arbiter;
  process.env.DEMO_CLIENT_KEYPAIR = FILES.client;
  process.env.DEMO_PROVIDER_KEYPAIR = FILES.provider;
  process.env.DEMO_ARBITER_KEYPAIR = FILES.arbiter;

  const { connection, program, mint, cfg } = clientFromEnv(env, nodeWallet(auth));

  console.log(`cluster    ${cfg.cluster}`);
  console.log(`rpc        ${cfg.rpcUrl}`);
  console.log(`program    ${cfg.programId}`);
  console.log(`authority  ${auth.publicKey.toBase58()}`);
  console.log("wrote (or reused) gitignored demo keypairs:");
  console.log(`  client    ${client.publicKey.toBase58()}`);
  console.log(`  provider  ${provider.publicKey.toBase58()}`);
  console.log(`  arbiter   ${arbiter.publicKey.toBase58()}`);

  const fundSol = fundSolTarget();
  console.log(`funding demo wallets with ${fundSol} SOL each (deployer reserve ${authorityReserveLamports() / LAMPORTS_PER_SOL} SOL)`);
  for (const [label, kp] of [["client", client], ["provider", provider], ["arbiter", arbiter]] as const) {
    try {
      await ensureSol(connection, auth, kp.publicKey, fundSol, label, cfg.cluster);
    } catch (e) {
      console.warn(`fund SOL ${label} failed: ${(e as Error).message}`);
    }
  }

  try {
    const info = await connection.getAccountInfo((await import("../lib/escrow")).allPdas(cfg.programId).config);
    if (!info) {
      const sig = await initialize(program, auth.publicKey, {
        feeRecipient: auth.publicKey,
        releaser: auth.publicKey,
        feeBps: 500,
        minTimeout: 1,
      });
      console.log(`initialized config  ${sig}`);
    } else {
      const onchain = await fetchConfig(program);
      console.log(`config already initialized, fee to ${onchain.feeRecipient.toBase58()}`);
    }
  } catch (e) {
    console.warn(`initialize skipped: ${(e as Error).message}`);
  }

  try {
    await mintTestUsdc(program, auth.publicKey, client.publicKey, 500_000_000n);
    await mintTestUsdc(program, auth.publicKey, provider.publicKey, 100_000_000n);
  } catch (e) {
    console.warn(`mint test USDC failed: ${(e as Error).message}`);
  }

  for (const [label, kp] of [["client", client], ["provider", provider], ["arbiter", arbiter]] as const) {
    const sol = (await connection.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
    const usdc = Number(await tokenBalance(connection, mint, kp.publicKey)) / 1_000_000;
    console.log(`${label.padEnd(10)} ${sol} SOL  ${usdc} test USDC`);
    console.log(`           ${explorerAccount(kp.publicKey.toBase58(), cfg.cluster, cfg.rpcUrl)}`);
  }

  console.log("");
  console.log("Add these to your repo-root .env (paths only, no secret JSON):");
  console.log("DEMO_ENABLED=true");
  console.log(`DEMO_CLIENT_KEYPAIR=${FILES.client}`);
  console.log(`DEMO_PROVIDER_KEYPAIR=${FILES.provider}`);
  console.log(`DEMO_ARBITER_KEYPAIR=${FILES.arbiter}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
