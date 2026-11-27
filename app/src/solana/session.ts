import type { Program } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import {
  makeConnection,
  makeProgram,
  makeProvider,
  nodeWallet,
  resolvedMint,
  type EscrowConfig,
  type TethranEscrow,
  type WalletLike,
} from "@escrow";
import { appEscrowConfig } from "./env";

export type EscrowSession = {
  cfg: EscrowConfig;
  connection: Connection;
  program: Program<TethranEscrow>;
  mint: PublicKey;
  wallet: WalletLike | null;
};

let session: EscrowSession | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

export function subscribeSession(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getConfig(): EscrowConfig {
  return session?.cfg ?? appEscrowConfig();
}

/** Read-only session (no connected wallet). Safe for account fetches. */
export function readSession(): EscrowSession {
  if (session) return session;
  const cfg = appEscrowConfig();
  const connection = makeConnection(cfg);
  const dummy = nodeWallet(Keypair.generate());
  const program = makeProgram(makeProvider(cfg, dummy, connection));
  return { cfg, connection, program, mint: resolvedMint(cfg), wallet: null };
}

export function setWallet(wallet: WalletLike | null): void {
  const cfg = appEscrowConfig();
  const connection = session?.connection ?? makeConnection(cfg);
  if (!wallet) {
    session = { cfg, connection, program: makeProgram(makeProvider(cfg, nodeWallet(Keypair.generate()), connection)), mint: resolvedMint(cfg), wallet: null };
    notify();
    return;
  }
  const program = makeProgram(makeProvider(cfg, wallet, connection));
  session = { cfg, connection, program, mint: resolvedMint(cfg), wallet };
  notify();
}

export function requireWallet(): { session: EscrowSession; wallet: WalletLike } {
  const s = session;
  if (!s?.wallet) throw new Error("Connect a Solana wallet first.");
  return { session: s, wallet: s.wallet };
}
