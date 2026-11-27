import { useEffect, useState, type ReactNode } from "react";

function pollarPublishableKey(): string {
  return (import.meta.env.VITE_POLLAR_API_KEY ?? "").trim();
}

export function pollarConfigured(): boolean {
  return pollarPublishableKey().startsWith("pub_");
}

/** Client-only Pollar wallet + stablecoin send/receive. Never claims a live naira ramp. */
export function PollarWallet() {
  const key = pollarPublishableKey();
  if (!key) {
    return (
      <div className="rounded-[var(--radius-card)] border p-4" data-testid="pollar-wallet">
        <h3 className="font-medium">Payout with Pollar</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Pollar gives a freelancer a Solana wallet (email, Google or GitHub login) and stablecoin send/receive on Solana.
          Test mode uses Solana devnet. Local bank ramps follow Pollar’s corridors; Nigerian naira is not offered, so this is not a live naira off-ramp.
          To enable it, set <span className="font-mono">VITE_POLLAR_API_KEY</span> to a Test publishable key (<span className="font-mono">pub_testnet_…</span>) from{" "}
          <a href="https://dashboard.pollar.xyz" target="_blank" rel="noreferrer" className="underline">dashboard.pollar.xyz</a>
          {" "}and allow this site’s origin under Developers → Websites.
        </p>
      </div>
    );
  }
  return <PollarIsland apiKey={key} />;
}

function PollarIsland({ apiKey }: { apiKey: string }) {
  const [tree, setTree] = useState<ReactNode>(<p className="text-sm text-muted-foreground">Loading Pollar…</p>);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([import("@pollar/react"), import("./PollarInner")])
      .then(([mod, inner]) => {
        if (cancelled) return;
        setTree(
          <mod.PollarProvider client={{ apiKey }}>
            <inner.PollarInner />
          </mod.PollarProvider>,
        );
      })
      .catch((e) => {
        if (!cancelled) {
          setTree(
            <p className="text-sm text-muted-foreground">
              Pollar SDK failed to load ({(e as Error).message}). The sandbox cash-out below still works. This is not a live naira off-ramp.
            </p>,
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiKey]);
  return (
    <div className="rounded-[var(--radius-card)] border p-4" data-testid="pollar-wallet">
      <h3 className="font-medium">Payout with Pollar</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Sign in to a Pollar wallet, then send or receive stablecoins on Solana (Test mode = devnet).
        Pollar’s local ramps, where available, are not a Nigerian naira off-ramp.
      </p>
      <div className="mt-3">{tree}</div>
    </div>
  );
}
