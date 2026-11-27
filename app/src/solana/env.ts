import { configFromEnv, type EscrowConfig } from "@escrow";

/** Vite inlines these statically. Scripts use process.env instead. */
export function appEscrowConfig(): EscrowConfig {
  const cluster = import.meta.env.VITE_SOLANA_CLUSTER;
  const rpc = import.meta.env.VITE_SOLANA_RPC;
  const programId = import.meta.env.VITE_PROGRAM_ID;
  const mint = import.meta.env.VITE_USDC_MINT;
  return configFromEnv({
    VITE_SOLANA_CLUSTER: typeof cluster === "string" ? cluster : undefined,
    VITE_SOLANA_RPC: typeof rpc === "string" ? rpc : undefined,
    VITE_PROGRAM_ID: typeof programId === "string" ? programId : undefined,
    VITE_USDC_MINT: typeof mint === "string" ? mint : undefined,
  });
}

export function appPublicOrigin(): string {
  const fromEnv = import.meta.env.VITE_PUBLIC_URL;
  if (typeof fromEnv === "string" && fromEnv.trim()) return fromEnv.trim().replace(/\/$/, "");
  if (typeof window !== "undefined" && window.location?.origin) return window.location.origin;
  return "http://localhost:3000";
}

export function envSettlement(): string | undefined {
  const v = import.meta.env.VITE_OFFRAMP_SETTLEMENT;
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}
