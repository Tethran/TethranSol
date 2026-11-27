import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Coins, LogOut, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { shortAddress, clusterLabel, type WalletState } from "@/wallet/external";
import { getConfig, subscribeSession } from "@/solana/session";
import { cn } from "@/lib/utils";
import { exitDemo, setDemoRole, useDemo, type DemoRole } from "@/solana/demo";
import { setRole } from "@/lib/role";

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
  const demo = useDemo();
  useEffect(() => {
    const sync = () => {
      const demoAddr = demo.active && demo.identities ? demo.identities[demo.role] : null;
      set({
        status: "ready",
        connected: Boolean(demoAddr || w.publicKey),
        address: demoAddr ?? w.publicKey?.toBase58() ?? null,
        chainId: null,
        cluster: getConfig().cluster,
        error: null,
      });
    };
    sync();
    return subscribeSession(sync);
  }, [w.publicKey, w.connected, demo.active, demo.role, demo.identities]);
  return s;
}

export function ConnectWallet() {
  const { publicKey, connected, disconnect, connecting } = useWallet();
  const modal = useWalletModal();
  const cfg = getConfig();
  const demo = useDemo();
  const address = (demo.active && demo.identities ? demo.identities[demo.role] : null) ?? publicKey?.toBase58() ?? null;

  const [demoMenu, setDemoMenu] = useState(false);
  if (demo.active && demo.identities && address) {
    const switchRole = (role: DemoRole) => {
      setDemoRole(role);
      setRole(role === "provider" ? "freelancer" : role === "arbiter" ? "arbiter" : "client");
      setDemoMenu(false);
    };
    return (
      <div className="relative group">
        <button type="button" data-testid="demo-session" aria-expanded={demoMenu} aria-haspopup="menu" onClick={() => setDemoMenu((o) => !o)} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-dashed border-progress px-4 text-sm">
          <span className="rounded-full bg-progress/30 px-1.5 py-0.5 font-mono text-[0.65rem] uppercase tracking-wider">Demo</span>
          <span className="capitalize">{demo.role === "provider" ? "Freelancer" : demo.role}</span>
          <span className="hidden font-mono text-xs text-muted-foreground sm:inline">{address.slice(0, 4)}…</span>
        </button>
        <div data-testid="demo-role-menu" hidden={!demoMenu} className={`${demoMenu ? "visible" : "invisible"} absolute right-0 z-50 mt-2 w-72 rounded-[var(--radius-card)] border bg-surface p-2 text-sm shadow-float group-hover:visible group-focus-within:visible`}>
          <p className="px-2 py-1 text-xs text-muted-foreground">Server-signed demo wallets. Not a real login. No Phantom needed.</p>
          {(["client", "provider", "arbiter"] as DemoRole[]).map((r) => (
            <button key={r} type="button" data-testid={`demo-role-${r}`} onClick={() => switchRole(r)} className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left capitalize hover:bg-line/60">
              <span>{r === "provider" ? "Freelancer" : r}</span>
              {demo.role === r && <span className="text-xs text-muted-foreground">current</span>}
            </button>
          ))}
          <button type="button" data-testid="exit-demo" onClick={() => { exitDemo(); setDemoMenu(false); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-danger hover:bg-line/60">Exit demo</button>
        </div>
      </div>
    );
  }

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

