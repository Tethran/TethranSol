import "@pollar/react/styles.css";
import { usePollar } from "@pollar/react";

/** Must only render under PollarProvider, and only on the client. */
export function PollarInner() {
  const p = usePollar();
  const solana =
    p.wallets.find((w) => String(w.chain ?? "").toLowerCase() === "solana") ?? p.wallet;
  return (
    <div className="grid gap-2">
      {p.isAuthenticated ? (
        <>
          <p className="font-mono text-xs break-all text-muted-foreground">
            {solana?.address
              ? `Solana ${solana.address}`
              : "Signed in — create or open a Solana wallet if none is shown."}
          </p>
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
