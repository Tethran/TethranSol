import { PublicKey } from "@solana/web3.js";
import { isPubkey, parsePubkey, usdToBase, baseToUsd } from "../escrow/config";

export type PayActionParams = {
  milestoneId: number[];
  amount: bigint;
  provider: PublicKey;
  arbiter: PublicKey;
  timeoutUnix: number;
  title: string;
  client: PublicKey | null;
};

export function milestoneIdToHex(id: number[] | Uint8Array): string {
  return Array.from(id, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function milestoneIdFromHex(hex: string): number[] {
  const h = hex.trim().toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{64}$/.test(h)) throw new Error("milestone id must be 32 bytes hex");
  const out: number[] = [];
  for (let i = 0; i < 64; i += 2) out.push(parseInt(h.slice(i, i + 2), 16));
  return out;
}

export function parsePayParams(url: URL): PayActionParams {
  const q = url.searchParams;
  const id = q.get("id") ?? q.get("milestone") ?? "";
  const amountRaw = (q.get("amount") ?? "").trim();
  const title = (q.get("title") ?? "Milestone").trim() || "Milestone";
  const timeoutRaw = (q.get("timeout") ?? "").trim();
  if (!id) throw new Error("Missing milestone id");
  const milestoneId = milestoneIdFromHex(id);
  if (!amountRaw) throw new Error("Missing amount");
  let amount: bigint;
  if (amountRaw.includes(".")) amount = usdToBase(Number(amountRaw));
  else amount = BigInt(amountRaw);
  if (amount <= 0n) throw new Error("Amount must be positive");
  const provider = parsePubkey(q.get("provider") ?? "", "provider");
  const arbiter = parsePubkey(q.get("arbiter") ?? "", "arbiter");
  const clientRaw = (q.get("client") ?? "").trim();
  const client = clientRaw ? parsePubkey(clientRaw, "client") : null;
  const timeoutUnix = timeoutRaw ? Number(timeoutRaw) : Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
  if (!Number.isFinite(timeoutUnix)) throw new Error("Invalid timeout");
  return { milestoneId, amount, provider, arbiter, timeoutUnix, title, client };
}

export function buildPayActionUrl(origin: string, p: {
  milestoneId: number[] | Uint8Array;
  amountBase?: bigint;
  amountUsd?: number;
  provider: string;
  arbiter: string;
  timeoutUnix: number;
  title: string;
  client?: string | null;
}): string {
  const u = new URL("/api/actions/pay", origin);
  u.searchParams.set("id", milestoneIdToHex(p.milestoneId));
  u.searchParams.set("amount", (p.amountBase ?? usdToBase(p.amountUsd ?? 0)).toString());
  u.searchParams.set("provider", p.provider);
  u.searchParams.set("arbiter", p.arbiter);
  u.searchParams.set("timeout", String(p.timeoutUnix));
  u.searchParams.set("title", p.title);
  if (p.client && isPubkey(p.client)) u.searchParams.set("client", p.client);
  return u.toString();
}

/** https://dial.to/?action=solana-action:<url-encoded action url> */
export function dialToUrl(actionUrl: string): string {
  return `https://dial.to/?action=${encodeURIComponent(`solana-action:${actionUrl}`)}`;
}

export function amountUsdLabel(amount: bigint): string {
  const n = baseToUsd(amount);
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}
