import { Keypair } from "@solana/web3.js";
import type { Country, EvidenceItem } from "@/api/types";

export interface StoredMilestone {
  id: string;
  milestoneId: number[];
  title: string;
  amountUsd: number;
  criteria: string;
  dueDate: string;
  invoiceId: string;
  fundTx?: string;
  approveTx?: string;
  releaseTx?: string;
  refundTx?: string;
  disputeTx?: string;
  evidence: EvidenceItem[];
  timeout: number;
  deliveryCheck?: import("@/api/types").DeliveryCheck;
  verdictHash?: string;
  submitTx?: string;
  disputeReason?: string;
  aiArbiter?: import("@/api/types").AiArbiterVote;
}

export interface StoredContract {
  id: string;
  title: string;
  providerName: string;
  clientName: string;
  clientEmail: string;
  client: string;
  provider: string;
  arbiter: string;
  country: Country;
  createdAt: string;
  milestones: StoredMilestone[];
}

const KEY = "tethran.solana.store.v1";
const KEYS_KEY = "tethran.solana.demo-keys.v1";
const EVENT = "tethran:store";

function canStore(): boolean {
  return typeof localStorage !== "undefined";
}

export function loadContracts(): StoredContract[] {
  if (!canStore()) return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredContract[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveContracts(cs: StoredContract[]): void {
  if (!canStore()) return;
  localStorage.setItem(KEY, JSON.stringify(cs));
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export function upsertContract(c: StoredContract): void {
  const all = loadContracts();
  const i = all.findIndex((x) => x.id === c.id);
  if (i >= 0) all[i] = c;
  else all.unshift(c);
  saveContracts(all);
}

export function findMilestone(id: string): { contract: StoredContract; milestone: StoredMilestone } | null {
  for (const c of loadContracts()) {
    const m = c.milestones.find((x) => x.id === id || x.invoiceId === id);
    if (m) return { contract: c, milestone: m };
  }
  return null;
}

export function patchMilestone(id: string, patch: Partial<StoredMilestone>): void {
  const all = loadContracts();
  for (const c of all) {
    const i = c.milestones.findIndex((x) => x.id === id || x.invoiceId === id);
    if (i >= 0) {
      c.milestones[i] = { ...c.milestones[i]!, ...patch };
      saveContracts(all);
      return;
    }
  }
}

export interface DemoKeys {
  providerSecret: number[];
  arbiterSecret: number[];
  provider: string;
  arbiter: string;
}

export function loadDemoKeys(): DemoKeys | null {
  if (!canStore()) return null;
  try {
    const raw = localStorage.getItem(KEYS_KEY);
    return raw ? (JSON.parse(raw) as DemoKeys) : null;
  } catch {
    return null;
  }
}

export function saveDemoKeys(keys: DemoKeys): void {
  if (!canStore()) return;
  localStorage.setItem(KEYS_KEY, JSON.stringify(keys));
}

export function onStoreChange(fn: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}

export function newId(prefix: string): string {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${id}`;
}

export function randomMilestoneId(): number[] {
  const bytes = new Uint8Array(32);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 32; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes);
}

export function generateDemoKeys(): DemoKeys {
  const existing = loadDemoKeys();
  if (existing) return existing;
  const provider = Keypair.generate();
  const arbiter = Keypair.generate();
  const keys: DemoKeys = {
    providerSecret: Array.from(provider.secretKey),
    arbiterSecret: Array.from(arbiter.secretKey),
    provider: provider.publicKey.toBase58(),
    arbiter: arbiter.publicKey.toBase58(),
  };
  saveDemoKeys(keys);
  return keys;
}
