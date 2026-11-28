import fs from "node:fs";
import path from "node:path";
import { Keypair } from "@solana/web3.js";
import { loadRootEnv } from "../store/load-env";

function resolveKeyFile(file: string): string | null {
  if (!file) return null;
  const candidates = path.isAbsolute(file)
    ? [file]
    : [
        path.resolve(process.cwd(), file),
        path.resolve(process.cwd(), "..", file),
      ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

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
    const rawFile = raw.endsWith(".json") ? resolveKeyFile(raw) : null;
    if (rawFile) {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(rawFile, "utf8")) as number[]));
    }
    const keyFile = resolveKeyFile(file);
    if (keyFile) {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(keyFile, "utf8")) as number[]));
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

/** HTTP e2e wallets. Kept separate from the public Demo Mode keys so test runs cannot dirty /u/ reputation. */
export function loadE2eKey(role: DemoRole): Keypair | null {
  loadRootEnv();
  const upper = role.toUpperCase();
  return fromSecretOrFile(`E2E_${upper}_SECRET`, `E2E_${upper}_KEYPAIR`);
}
