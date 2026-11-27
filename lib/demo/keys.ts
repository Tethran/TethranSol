import fs from "node:fs";
import { Keypair } from "@solana/web3.js";
import { loadRootEnv } from "../store/load-env";

export type DemoRole = "client" | "provider" | "arbiter";

export interface DemoIdentities {
  client: string;
  provider: string;
  arbiter: string;
}

function fromSecretOrFile(secretEnv: string, fileEnv: string): Keypair | null {
  const raw = (process.env[secretEnv] ?? "").trim();
  const file = (process.env[fileEnv] ?? "").trim();
  try {
    if (raw.startsWith("[")) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
    if (raw.endsWith(".json") && fs.existsSync(raw)) {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(raw, "utf8")) as number[]));
    }
    if (file && fs.existsSync(file)) {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8")) as number[]));
    }
  } catch {
    return null;
  }
  return null;
}

export function demoEnabled(): boolean {
  loadRootEnv();
  const flag = (process.env["DEMO_ENABLED"] ?? "true").trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  return Boolean(loadDemoKey("client") && loadDemoKey("provider") && loadDemoKey("arbiter"));
}

export function loadDemoKey(role: DemoRole): Keypair | null {
  loadRootEnv();
  const upper = role.toUpperCase();
  return fromSecretOrFile(`DEMO_${upper}_SECRET`, `DEMO_${upper}_KEYPAIR`);
}

export function demoIdentities(): DemoIdentities | null {
  const client = loadDemoKey("client");
  const provider = loadDemoKey("provider");
  const arbiter = loadDemoKey("arbiter");
  if (!client || !provider || !arbiter) return null;
  return {
    client: client.publicKey.toBase58(),
    provider: provider.publicKey.toBase58(),
    arbiter: arbiter.publicKey.toBase58(),
  };
}
