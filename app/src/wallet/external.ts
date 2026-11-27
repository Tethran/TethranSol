// Connected Solana wallets (Phantom, Solflare) via wallet-adapter.
// Connecting is not a login: it only lets this browser ask the wallet to sign transactions.
import { ApiError } from "@/api/http";
import { shortAddress as shortPk, type ClusterName } from "@escrow";
import { getConfig, subscribeSession, readSession } from "@/solana/session";

export { shortAddress } from "@escrow";
export type WalletStatus = "idle" | "loading" | "ready" | "missing-project-id" | "error";
export interface WalletState {
  status: WalletStatus;
  connected: boolean;
  address: string | null;
  chainId: number | null;
  cluster: ClusterName;
  error: string | null;
}

function snapshot(): WalletState {
  const s = readSession();
  return {
    status: "ready",
    connected: !!s.wallet,
    address: s.wallet?.publicKey.toBase58() ?? null,
    chainId: null,
    cluster: s.cfg.cluster,
    error: null,
  };
}

const listeners = new Set<(s: WalletState) => void>();
function emit() {
  const s = snapshot();
  listeners.forEach((l) => l(s));
}
if (typeof window !== "undefined") subscribeSession(emit);

export const externalWallet = {
  get state(): WalletState {
    return snapshot();
  },
  subscribe(l: (s: WalletState) => void) {
    listeners.add(l);
    l(snapshot());
    return () => { listeners.delete(l); };
  },
  async connect() {
    throw new ApiError("USE_ADAPTER", "Use the Connect wallet button.");
  },
  async disconnect() {
    throw new ApiError("USE_ADAPTER", "Use the wallet menu to disconnect.");
  },
  wrongNetwork: () => false,
};

export function clusterLabel(cluster: ClusterName = getConfig().cluster): string {
  if (cluster === "devnet") return "Solana devnet";
  if (cluster === "localnet") return "Local Solana validator";
  if (cluster === "testnet") return "Solana testnet";
  return "Solana";
}

export function classifyWalletError(e: unknown): { code: "REJECTED" | "WRONG_NETWORK" | "WALLET_ERROR"; message: string } {
  const msg = String((e as { message?: string } | undefined)?.message ?? e ?? "");
  if (/user (rejected|denied)|rejected the request|cancelled/i.test(msg)) {
    return { code: "REJECTED", message: "You declined the request in your wallet. Nothing was signed or sent." };
  }
  return { code: "WALLET_ERROR", message: msg.slice(0, 200) || "The wallet returned an error." };
}

export { shortPk };
