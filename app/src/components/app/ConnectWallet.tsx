import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Coins, LogOut, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { shortAddress, clusterLabel, type WalletState } from "@/wallet/external";
import { getConfig, subscribeSession } from "@/solana/session";
import { cn } from "@/lib/utils";

export function useExternalWallet(): WalletState {
  const w = useWallet();
  const [s, set] = useState<WalletState>({
    status: "ready",
    connected: !!w.publicKey,
    address: w.publicKey?.toBase58() ?? null,
    chainId: null,
    cluster: getConfig().cluster,
    error: null,
  });
  useEffect(() => {
    const sync = () => {
      set({
        status: "ready",
        connected: !!w.publicKey,
        address: w.publicKey?.toBase58() ?? null,
        chainId: null,
        cluster: getConfig().cluster,
        error: null,
      });
    };
    sync();
    return subscribeSession(sync);
  }, [w.publicKey, w.connected]);
  return s;
}

export function ConnectWallet() {
  const { publicKey, connected, disconnect, connecting } = useWallet();
  const modal = useWalletModal();
  const cfg = getConfig();
  const address = publicKey?.toBase58() ?? null;

  if (!connected || !address) {
    return (
      <button
        data-testid="connect-wallet"
        disabled={connecting}
        title="Connect Phantom or Solflare"
        onClick={() => modal.setVisible(true)}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm hover:border-ink disabled:opacity-50"
      >
        <Wallet className="size-4" aria-hidden />
        <span className="hidden md:inline">{connecting ? "Connecting…" : "Connect wallet"}</span>
      </button>
    );
  }

  return (
    <div className="relative group">
      <button
        data-testid="wallet-connected"
        className={cn("inline-flex min-h-11 items-center gap-2 rounded-full border px-4 font-mono text-sm hover:border-ink")}
      >
        <Wallet className="size-4" aria-hidden />
        {shortAddress(address)}
      </button>
      <div className="invisible absolute right-0 z-50 mt-2 w-72 rounded-[var(--radius-card)] border bg-surface p-2 text-sm shadow-float group-hover:visible group-focus-within:visible">
        <p className="px-2 py-1 text-xs text-muted-foreground">{clusterLabel(cfg.cluster)}. Not a login.</p>
        <button
          data-testid="get-test-usdt"
          onClick={async () => {
            try {
              const r = await api.getTestUsdt(address);
              toast.success(`100 test USDC sent to ${shortAddress(address)}`, {
                description: r.explorer ? r.note : r.note,
                action: r.explorer ? { label: "Explorer", onClick: () => window.open(r.explorer, "_blank") } : undefined,
              });
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-line/60"
        >
          <Coins className="size-4" aria-hidden />Get test USDC
        </button>
        <p className="px-2 pb-1 text-xs text-muted-foreground">You need a little SOL for transaction fees.</p>
        <button onClick={() => void disconnect()} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-line/60">
          <LogOut className="size-4" aria-hidden />Disconnect
        </button>
      </div>
    </div>
  );
}

