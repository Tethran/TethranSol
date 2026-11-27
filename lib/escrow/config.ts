import { PublicKey } from "@solana/web3.js";

export type ClusterName = "localnet" | "devnet" | "testnet" | "mainnet-beta";

export const DEFAULT_PROGRAM_ID = "2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p";
export const USDC_DECIMALS = 6;
export const FEE_BPS = 500;

export interface EscrowConfig {
  programId: string;
  cluster: ClusterName;
  rpcUrl: string;
  /** If empty, the mint PDA is used. */
  usdcMint: string;
}

export function defaultRpc(cluster: ClusterName): string {
  if (cluster === "devnet") return "https://api.devnet.solana.com";
  if (cluster === "testnet") return "https://api.testnet.solana.com";
  if (cluster === "mainnet-beta") return "https://api.mainnet-beta.solana.com";
  return "http://127.0.0.1:8899";
}

export function parseCluster(raw: string | undefined): ClusterName {
  const v = (raw ?? "").trim();
  if (v === "devnet" || v === "testnet" || v === "mainnet-beta" || v === "localnet") return v;
  if (v === "localhost" || v === "local" || v === "") return "localnet";
  return "localnet";
}

export function configFromEnv(env: Record<string, string | undefined> = {}): EscrowConfig {
  const cluster = parseCluster(env["VITE_SOLANA_CLUSTER"] ?? env["SOLANA_CLUSTER"]);
  const rpcUrl = (env["VITE_SOLANA_RPC"] ?? env["SOLANA_RPC"] ?? "").trim() || defaultRpc(cluster);
  const programId = (env["VITE_PROGRAM_ID"] ?? env["PROGRAM_ID"] ?? "").trim() || DEFAULT_PROGRAM_ID;
  const usdcMint = (env["VITE_USDC_MINT"] ?? env["USDC_MINT"] ?? "").trim();
  return { programId, cluster, rpcUrl, usdcMint };
}

/** Case-sensitive base58 compare. Solana addresses must not be lowercased. */
export function samePubkey(a: string, b: string): boolean {
  return a.trim() === b.trim();
}

export function isPubkey(value: string): boolean {
  try {
    const k = new PublicKey(value);
    return k.toBase58() === value.trim();
  } catch {
    return false;
  }
}

export function parsePubkey(value: string, label = "address"): PublicKey {
  const v = value.trim();
  if (!v) throw new Error(`${label} is required`);
  try {
    const k = new PublicKey(v);
    if (k.toBase58() !== v) throw new Error("canonical form mismatch");
    return k;
  } catch {
    throw new Error(`${label} is not a valid Solana address`);
  }
}

export function shortAddress(a: string | null | undefined): string {
  if (!a) return "";
  return a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}

export function explorerTx(signature: string, cluster: ClusterName, rpcUrl?: string): string {
  if (cluster === "devnet" || cluster === "testnet") {
    return `https://explorer.solana.com/tx/${signature}?cluster=${cluster}`;
  }
  if (cluster === "mainnet-beta") return `https://explorer.solana.com/tx/${signature}`;
  const url = encodeURIComponent(rpcUrl || defaultRpc("localnet"));
  return `https://explorer.solana.com/tx/${signature}?cluster=custom&customUrl=${url}`;
}

export function explorerAccount(address: string, cluster: ClusterName, rpcUrl?: string): string {
  if (cluster === "devnet" || cluster === "testnet") {
    return `https://explorer.solana.com/address/${address}?cluster=${cluster}`;
  }
  if (cluster === "mainnet-beta") return `https://explorer.solana.com/address/${address}`;
  const url = encodeURIComponent(rpcUrl || defaultRpc("localnet"));
  return `https://explorer.solana.com/address/${address}?cluster=custom&customUrl=${url}`;
}

export function usdToBase(usd: number): bigint {
  return BigInt(Math.round(usd * 10 ** USDC_DECIMALS));
}

export function baseToUsd(base: bigint | string | number): number {
  return Number(BigInt(String(base))) / 10 ** USDC_DECIMALS;
}

export function platformFeeBase(amount: bigint, feeBps = FEE_BPS): bigint {
  return (amount * BigInt(feeBps) + 5000n) / 10000n;
}

export function bytesToHex(bytes: number[] | Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function hexToBytes(hex: string): number[] {
  const h = hex.trim().toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]*$/.test(h) || h.length !== 64) throw new Error("Expected a 32-byte hex id");
  const out: number[] = [];
  for (let i = 0; i < h.length; i += 2) out.push(parseInt(h.slice(i, i + 2), 16));
  return out;
}

export function isMilestoneHex(value: string): boolean {
  return /^[0-9a-fA-F]{64}$/.test(value.trim());
}
