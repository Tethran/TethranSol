/**
 * Create (or reuse) server-held demo keypairs and fund them with SOL + test USDC.
 *
 *   CLUSTER=localnet npx tsx scripts/demo-init.ts
 *
 * Writes keys/demo-{client,provider,arbiter}.json (gitignored). Never prints secrets.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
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

async function airdrop(connection: { requestAirdrop: Function; getLatestBlockhash: Function; confirmTransaction: Function; getBalance: Function }, pk: import("@solana/web3.js").PublicKey, sol: number) {
  const lamports = sol * LAMPORTS_PER_SOL;
  const bal = await connection.getBalance(pk);
  if (bal >= lamports) return;
  const sig = await connection.requestAirdrop(pk, lamports);
  const latest = await connection.getLatestBlockhash();
  await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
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

  for (const [label, kp] of [["client", client], ["provider", provider], ["arbiter", arbiter], ["authority", auth]] as const) {
    try {
      await airdrop(connection, kp.publicKey, 2);
    } catch (e) {
      console.warn(`airdrop ${label} failed: ${(e as Error).message}`);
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
