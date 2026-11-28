import { useEffect, useState } from "react";
import { friendlyOnchainMessage, isAlreadyVoted } from "@/lib/onchain-error";
import { ApiError } from "@/api/http";

export type DemoRole = "client" | "provider" | "arbiter";

export interface DemoIdentities {
  client: string;
  provider: string;
  arbiter: string;
}

export interface DemoState {
  active: boolean;
  role: DemoRole;
  identities: DemoIdentities | null;
}

const KEY = "tethran.demo.v1";
const EVENT = "tethran:demo";

const empty: DemoState = { active: false, role: "client", identities: null };

function read(): DemoState {
  if (typeof localStorage === "undefined") return empty;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    if (!parsed.active || !parsed.identities) return empty;
    const role = parsed.role === "provider" || parsed.role === "arbiter" ? parsed.role : "client";
    return { active: true, role, identities: parsed.identities };
  } catch {
    return empty;
  }
}

function write(state: DemoState): void {
  if (typeof localStorage === "undefined") return;
  if (state.active && state.identities) localStorage.setItem(KEY, JSON.stringify(state));
  else localStorage.removeItem(KEY);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export function readDemo(): DemoState {
  return read();
}

export function isDemoActive(): boolean {
  return read().active;
}

export function demoAddress(): string | null {
  const s = read();
  if (!s.active || !s.identities) return null;
  return s.identities[s.role];
}

export function enterDemo(identities: DemoIdentities, role: DemoRole = "client"): void {
  write({ active: true, role, identities });
}

export function setDemoRole(role: DemoRole): void {
  const s = read();
  if (!s.active || !s.identities) return;
  write({ ...s, role });
}

export function exitDemo(): void {
  write(empty);
}

export function useDemo(): DemoState {
  const [state, set] = useState<DemoState>(empty);
  useEffect(() => {
    set(read());
    const sync = () => set(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return state;
}

export async function fetchDemoStatus(): Promise<{
  enabled: boolean;
  identities: DemoIdentities | null;
  balances: Record<string, number> | null;
  note?: string;
}> {
  const res = await fetch("/api/demo/status");
  return res.json() as Promise<{
    enabled: boolean;
    identities: DemoIdentities | null;
    balances: Record<string, number> | null;
    note?: string;
  }>;
}

export async function demoAction(body: Record<string, unknown>): Promise<{ tx: string; explorer: string; action: string; role: string }> {
  const res = await fetch("/api/demo/action", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { tx?: string; explorer?: string; action?: string; role?: string; error?: string };
  if (!res.ok || !json.tx) {
    const raw = json.error ?? `Demo action failed (${res.status})`;
    throw new ApiError(isAlreadyVoted(raw) ? "ALREADY_VOTED" : "DEMO_ACTION", friendlyOnchainMessage(raw), res.status);
  }
  return { tx: json.tx, explorer: json.explorer ?? "", action: json.action ?? "", role: json.role ?? "" };
}
