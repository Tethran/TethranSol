import type { PayoutRecord } from "./types";

const KEY = "tethran.solana.payouts.v1";

function canStore(): boolean {
  return typeof localStorage !== "undefined";
}

export function loadPayouts(): PayoutRecord[] {
  if (!canStore()) return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PayoutRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePayouts(rows: PayoutRecord[]): void {
  if (!canStore()) return;
  localStorage.setItem(KEY, JSON.stringify(rows));
}

export function upsertPayout(row: PayoutRecord): PayoutRecord {
  const all = loadPayouts();
  const i = all.findIndex((x) => x.id === row.id);
  if (i >= 0) all[i] = row;
  else all.unshift(row);
  savePayouts(all);
  return row;
}

export function newPayoutId(): string {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `po-${id}`;
}
