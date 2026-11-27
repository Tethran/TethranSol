import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { usd } from "@/components/tethran/ui";
import { shortAddress, clusterLabel } from "@/wallet/external";
import { reviewDeposit, type DepositCall, type DepositReview } from "@/wallet/pay";
import { useExternalWallet } from "@/components/app/ConnectWallet";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";

export function ExternalPay({ milestoneId, onPaid }: { milestoneId: string; onPaid: () => void }) {
  const w = useExternalWallet();
  const modal = useWalletModal();
  const [call, setCall] = useState<DepositCall | null>(null);
  const [review, setReview] = useState<DepositReview | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    try {
      const c = (call ?? (await api.depositCall(milestoneId))) as DepositCall;
      setCall(c);
      setReview(reviewDeposit(c, w.address));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  useEffect(() => { void refresh(); }, [w.connected, w.address]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!w.connected) {
    return (
      <div className="mt-4 rounded-[var(--radius-input)] border p-3 text-sm" data-testid="external-pay">
        <p>Connect the Solana wallet that is this contract's client to fund escrow in test USDC.</p>
        <button onClick={() => modal.setVisible(true)} className="mt-2 inline-flex min-h-11 items-center rounded-full border px-4 text-sm hover:border-ink">Connect wallet</button>
      </div>
    );
  }
  return (
    <div className="mt-4 grid gap-2 rounded-[var(--radius-input)] border p-3 text-sm" data-testid="external-pay">
      {!review ? <p className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" aria-hidden />Preparing the review…</p> : (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-muted-foreground">From</dt><dd className="font-mono">{shortAddress(review.from)}</dd>
            <dt className="text-muted-foreground">To</dt><dd>{review.recipientName} <span className="font-mono text-xs text-muted-foreground">{shortAddress(review.recipientAddress)}</span></dd>
            <dt className="text-muted-foreground">Network</dt><dd>{review.network}</dd>
            <dt className="text-muted-foreground">Amount</dt><dd>{usd(Number(review.amount))} test USDC</dd>
            <dt className="text-muted-foreground">Network fee</dt><dd>{review.feeNote}</dd>
          </dl>
          {review.blocked.map((b) => <p key={b.code} className="flex items-start gap-2 text-danger"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{b.detail}</p>)}
          <button data-testid="external-send" disabled={!review.canSend || busy} onClick={async () => {
            setBusy(true);
            try {
              const r = await api.payInvoice(milestoneId, "connected");
              toast.success("Escrow funded on Solana.", {
                action: r.explorer ? { label: "Explorer", onClick: () => window.open(r.explorer, "_blank") } : undefined,
              });
              onPaid();
            } catch (e) { toast.error((e as Error).message); await refresh(); } finally { setBusy(false); }
          }} className="min-h-11 rounded-full bg-ink px-5 text-on-dark disabled:opacity-40">{busy ? "Sending and confirming…" : "Confirm and send from my wallet"}</button>
        </>
      )}
    </div>
  );
}
