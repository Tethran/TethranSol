const DEFAULT_PROGRAM_ID = "2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p";

export function programId(): string {
  const id = (import.meta.env.VITE_PROGRAM_ID ?? "").trim();
  return id || DEFAULT_PROGRAM_ID;
}

export function programExplorerUrl(): string {
  const id = programId();
  const cluster = (import.meta.env.VITE_SOLANA_CLUSTER ?? "devnet").trim() || "devnet";
  if (cluster === "mainnet-beta") return `https://explorer.solana.com/address/${id}`;
  return `https://explorer.solana.com/address/${id}?cluster=${cluster}`;
}

/** Short invoice number derived from the 32-byte milestone id. */
export function invoiceNumber(milestoneHex?: string, fallback = "PDA"): string {
  const h = (milestoneHex ?? "").replace(/^0x/, "").toUpperCase();
  if (h.length >= 8) return `INV-${h.slice(0, 8)}`;
  return fallback.startsWith("INV-") ? fallback : `INV-${fallback}`;
}
