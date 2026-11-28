import "@pollar/react/styles.css";
import { usePollar } from "@pollar/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { tokenBalance, baseToUsd } from "@escrow";
import { toast } from "sonner";
import { readSession } from "@/solana/session";

/** Must only render under PollarProvider, and only on the client. */
export function PollarInner() {
  const p = usePollar();
  const solana =
    p.wallets.find((w) => String(w.chain ?? "").toLowerCase() === "solana") ?? p.wallet;
  const address = solana?.address ?? null;
  const [bal, setBal] = useState<number | null>(null);
  useEffect(() => {
    if (!address) { setBal(null); return; }
    let live = true;
    const load = () => {
      const { connection, mint } = readSession();
      tokenBalance(connection, mint, new PublicKey(address)).then((b) => { if (live) setBal(baseToUsd(b)); }).catch(() => { if (live) setBal(null); });
    };
    load();
    const t = setInterval(load, 8000);
    return () => { live = false; clearInterval(t); };
  }, [address]);
  return (
    <div className="grid gap-2">
      {p.isAuthenticated ? (
        <>
          <p className="font-mono text-xs break-all text-muted-foreground">
            {solana?.address
              ? `Solana ${solana.address}`
              : "Signed in — create or open a Solana wallet if none is shown."}
          </p>
          {address && (
            <div className="rounded-[var(--radius-input)] border border-dashed p-3 text-sm" data-testid="pollar-payout">
              <p className="font-medium">Use this Pollar wallet as your freelancer payout address</p>
              <p className="mt-1 text-muted-foreground">No Phantom needed: give this address to your client. When they release a milestone, the test USDC lands here{bal !== null ? <> (now {bal.toFixed(2)} Tethran test USDC)</> : null}.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" data-testid="pollar-copy" className="min-h-11 rounded-full border px-4 text-sm hover:border-ink" onClick={() => { void navigator.clipboard?.writeText(address); toast.success("Pollar wallet address copied"); }}>Copy address</button>
                <Link to="/app/contracts/new" search={{ provider: address }} className="inline-flex min-h-11 items-center rounded-full border px-4 text-sm hover:border-ink">Start a contract paying this wallet</Link>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="min-h-11 rounded-full bg-ink px-4 text-sm text-on-dark" onClick={() => p.openSendModal()}>Send</button>
            <button type="button" className="min-h-11 rounded-full border px-4 text-sm hover:border-ink" onClick={() => p.openReceiveModal()}>Receive</button>
            <button type="button" className="min-h-11 rounded-full border px-4 text-sm hover:border-ink" onClick={() => p.openWalletBalanceModal()}>Balance</button>
            <button type="button" className="min-h-11 rounded-full border px-4 text-sm hover:border-ink" onClick={() => p.openRampModal()}>Local ramp</button>
            <button type="button" className="min-h-11 rounded-full border px-4 text-sm hover:border-ink" onClick={() => p.logout()}>Sign out</button>
          </div>
        </>
      ) : (
        <button type="button" className="min-h-11 rounded-full bg-ink px-4 text-sm text-on-dark" onClick={() => p.openLoginModal()}>
          Sign in with Pollar
        </button>
      )}
    </div>
  );
}
