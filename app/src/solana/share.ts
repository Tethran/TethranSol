// Cross-browser contract sharing. Contract metadata (titles, criteria, names) lives in each browser's localStorage,
// while the money and the parties live on-chain. Two things make a contract usable by different people:
//  1. a self-contained share link (/join?c=...) that carries the metadata (never secrets), and
//  2. on-chain discovery: a connected wallet finds every escrow where it is client, freelancer or arbiter.
import { PublicKey } from "@solana/web3.js";
import { baseToUsd, bytesToHex, isPubkey } from "@escrow";
import type { Country } from "@/api/types";
import { loadContracts, saveContracts, upsertContract, type StoredContract, type StoredMilestone } from "./store";
import { appPublicOrigin } from "./env";
import { readSession } from "./session";

type SharedMilestone = Pick<StoredMilestone, "id" | "milestoneId" | "title" | "amountUsd" | "criteria" | "dueDate" | "invoiceId" | "timeout">;
type SharedContract = Pick<StoredContract, "id" | "title" | "providerName" | "clientName" | "client" | "provider" | "arbiter" | "country" | "createdAt"> & { milestones: SharedMilestone[] };

const VERSION = 1;

function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(s: string): string {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Encode a contract for a share link. No client email, no evidence, no keys. */
export function encodeContract(c: StoredContract): string {
  const payload: SharedContract & { v: number } = {
    v: VERSION,
    id: c.id,
    title: c.title,
    providerName: c.providerName,
    clientName: c.clientName,
    client: c.client,
    provider: c.provider,
    arbiter: c.arbiter,
    country: c.country,
    createdAt: c.createdAt,
    milestones: c.milestones.map((m) => ({
      id: m.id, milestoneId: m.milestoneId, title: m.title, amountUsd: m.amountUsd,
      criteria: m.criteria, dueDate: m.dueDate, invoiceId: m.invoiceId, timeout: m.timeout,
    })),
  };
  return b64urlEncode(JSON.stringify(payload));
}

export function decodeContract(raw: string): SharedContract {
  let parsed: unknown;
  try { parsed = JSON.parse(b64urlDecode(raw.trim())); } catch { throw new Error("This contract link is damaged. Ask the sender for a new one."); }
  const p = parsed as Partial<SharedContract> & { v?: number };
  if (!p || p.v !== VERSION || typeof p.id !== "string" || !Array.isArray(p.milestones) || p.milestones.length === 0) throw new Error("This contract link is not valid.");
  for (const a of [p.client, p.provider, p.arbiter]) if (typeof a !== "string" || !isPubkey(a)) throw new Error("This contract link has an invalid wallet address.");
  for (const m of p.milestones) {
    if (!m || typeof m.id !== "string" || !Array.isArray(m.milestoneId) || m.milestoneId.length !== 32 || !(Number(m.amountUsd) > 0)) throw new Error("This contract link has an invalid milestone.");
  }
  return {
    id: p.id,
    title: String(p.title ?? "Contract").slice(0, 200),
    providerName: String(p.providerName ?? "Freelancer").slice(0, 120),
    clientName: String(p.clientName ?? "Client").slice(0, 120),
    client: p.client as string,
    provider: p.provider as string,
    arbiter: p.arbiter as string,
    country: (p.country ?? "NG") as Country,
    createdAt: String(p.createdAt ?? new Date().toISOString()),
    milestones: p.milestones.map((m) => ({
      id: String(m.id), milestoneId: m.milestoneId.map((n) => Number(n) & 255), title: String(m.title ?? "Milestone").slice(0, 200),
      amountUsd: Number(m.amountUsd), criteria: String(m.criteria ?? "").slice(0, 2000), dueDate: String(m.dueDate ?? ""),
      invoiceId: String(m.invoiceId ?? m.id), timeout: Number(m.timeout) || 0,
    })),
  };
}

export function contractShareUrl(c: StoredContract): string {
  return `${appPublicOrigin()}/join?c=${encodeContract(c)}`;
}

/** Merge a shared contract into this browser. Keeps local evidence/tx hashes; replaces discovered stubs. */
export function importSharedContract(shared: SharedContract): StoredContract {
  const existing = loadContracts().find((c) => c.milestones.some((m) => shared.milestones.some((s) => bytesToHex(s.milestoneId) === bytesToHex(m.milestoneId))));
  const merged: StoredContract = {
    id: existing?.id ?? shared.id,
    title: shared.title,
    providerName: shared.providerName,
    clientName: shared.clientName,
    clientEmail: existing?.clientEmail ?? "",
    client: shared.client,
    provider: shared.provider,
    arbiter: shared.arbiter,
    country: shared.country,
    createdAt: shared.createdAt,
    milestones: shared.milestones.map((s) => {
      const old = existing?.milestones.find((m) => bytesToHex(m.milestoneId) === bytesToHex(s.milestoneId));
      return {
        ...(old ?? { evidence: [] }),
        id: old?.id ?? s.id,
        milestoneId: s.milestoneId,
        title: s.title,
        amountUsd: s.amountUsd,
        criteria: s.criteria,
        dueDate: s.dueDate,
        invoiceId: old?.invoiceId ?? s.invoiceId,
        timeout: s.timeout || old?.timeout || Math.floor(Date.now() / 1000) + 7 * 24 * 3600,
        evidence: old?.evidence ?? [],
      } as StoredMilestone;
    }),
  };
  upsertContract(merged);
  return merged;
}

/**
 * Find every escrow on-chain where `wallet` is the client, freelancer or arbiter, and add the ones this browser
 * does not know yet as plain "discovered" contracts (parties and amount come from the chain; titles from a share link).
 */
export async function syncOnchain(wallet: string): Promise<number> {
  if (!isPubkey(wallet)) return 0;
  const { program } = readSession();
  const me = new PublicKey(wallet).toBase58();
  // Milestone layout: 8-byte discriminator, funder, client, provider, arbiter.
  const offsets = [8 + 32, 8 + 64, 8 + 96];
  const found = new Map<string, Awaited<ReturnType<typeof program.account.milestone.all>>[number]>();
  const results = await Promise.all(offsets.map((offset) => program.account.milestone.all([{ memcmp: { offset, bytes: me } }]).catch(() => [])));
  for (const list of results) for (const r of list) found.set(r.publicKey.toBase58(), r);
  const known = new Set(loadContracts().flatMap((c) => c.milestones.map((m) => bytesToHex(m.milestoneId))));
  const fresh: StoredContract[] = [];
  for (const { account: a } of found.values()) {
    const hex = bytesToHex(a.milestoneId as number[]);
    if (known.has(hex)) continue;
    const created = Number(a.timeout) ? new Date((Number(a.timeout) - 7 * 24 * 3600) * 1000).toISOString() : new Date().toISOString();
    fresh.push({
      id: `ct-onchain-${hex.slice(0, 16)}`,
      title: `Escrow ${hex.slice(0, 8)}`,
      providerName: "Freelancer",
      clientName: "Client",
      clientEmail: "",
      client: a.client.toBase58(),
      provider: a.provider.toBase58(),
      arbiter: a.arbiter.toBase58(),
      country: "NG",
      createdAt: created,
      milestones: [{
        id: `ms-onchain-${hex.slice(0, 16)}`,
        milestoneId: Array.from(a.milestoneId as number[]),
        title: `Milestone ${hex.slice(0, 8)}`,
        amountUsd: baseToUsd(a.amount.toString()),
        criteria: "Discovered on-chain. Ask the client for the contract link to see the agreed acceptance criteria.",
        dueDate: "",
        invoiceId: `inv-onchain-${hex.slice(0, 16)}`,
        evidence: [],
        timeout: Number(a.timeout),
      }],
    });
  }
  if (fresh.length) saveContracts([...fresh, ...loadContracts()]);
  return fresh.length;
}
