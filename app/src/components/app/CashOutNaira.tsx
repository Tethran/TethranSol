import { Banknote, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "@/api";
import { NIGERIAN_BANKS, isNuban, type CashOutQuote, type PayoutRecord } from "@offramp";
import { useExternalWallet } from "@/components/app/ConnectWallet";
import { TxLink } from "@/components/app/TxLink";
import { usd } from "@/components/tethran/ui";

function naira(n: number): string {
  return `₦${n.toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
}

export function CashOutNaira({
  compact = false,
  milestoneId,
  defaultAmount,
}: {
  compact?: boolean;
  milestoneId?: string;
  defaultAmount?: number;
}) {
  const wallet = useExternalWallet();
  const [amount, setAmount] = useState(defaultAmount && defaultAmount > 0 ? String(defaultAmount) : "");
  const [bankCode, setBankCode] = useState("058");
  const [account, setAccount] = useState("");
  const [quote, setQuote] = useState<CashOutQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [payouts, setPayouts] = useState<PayoutRecord[]>(() => api.listPayouts());
  const usdc = Number(amount) || 0;
  const valid = usdc > 0 && isNuban(account) && !!bankCode;

  useEffect(() => {
    if (!(usdc > 0)) { setQuote(null); return; }
    let cancelled = false;
    setQuoting(true);
    const t = setTimeout(() => {
      void api.quoteCashOut(usdc).then((q) => { if (!cancelled) setQuote(q); }).catch(() => { if (!cancelled) setQuote(null); }).finally(() => { if (!cancelled) setQuoting(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [usdc]);

  const shown = useMemo(() => payouts.filter((p) => !milestoneId || p.milestoneId === milestoneId), [payouts, milestoneId]);

  const confirm = async () => {
    if (!valid || !wallet.connected) return;
    setBusy(true);
    try {
      const row = await api.cashOut({ usdc, bankCode, accountNumber: account, ...(milestoneId ? { milestoneId } : {}), ...(quote ? { quote } : {}) });
      setPayouts(api.listPayouts());
      toast.success("Sandbox payout recorded as paid.", {
        description: "USDC was sent on-chain to the settlement address. No naira was sent to a real bank.",
        action: row.explorer ? { label: "Explorer", onClick: () => window.open(row.explorer!, "_blank") } : undefined,
      });
    } catch (e) {
      toast.error((e as Error).message);
      setPayouts(api.listPayouts());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-[var(--radius-card)] border border-dashed border-progress bg-progress/10 p-4" data-testid="cash-out-naira">
      <div className="flex items-start gap-3">
        <Banknote className="mt-0.5 size-5 shrink-0 text-forest" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">Cash out to naira</h3>
            <span className="rounded-full border border-progress px-2 py-0.5 font-mono text-[0.68rem] uppercase tracking-wider">Sandbox payout</span>
          </div>
          <p className={compact ? "mt-1 text-sm text-muted-foreground" : "mt-1 text-sm text-muted-foreground"}>
            This is a sandbox. You send test USDC on-chain to a settlement address with a payout memo.
            <span className="font-medium"> No naira is sent to a real bank. This is not a live off-ramp.</span>
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">USDC amount
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                className="h-11 rounded-[var(--radius-input)] border bg-background px-3 font-mono" aria-label="USDC amount to cash out" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Nigerian bank
              <select value={bankCode} onChange={(e) => setBankCode(e.target.value)} className="h-11 rounded-[var(--radius-input)] border bg-background px-3" aria-label="Bank">
                {NIGERIAN_BANKS.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Account number (10 digits)
              <input inputMode="numeric" maxLength={10} value={account} onChange={(e) => setAccount(e.target.value.replace(/\D/g, "").slice(0, 10))}
                className="h-11 rounded-[var(--radius-input)] border bg-background px-3 font-mono" aria-invalid={!!account && !isNuban(account)} aria-label="Account number" />
              {account && !isNuban(account) && <span className="text-xs font-normal text-danger">Use a 10-digit NUBAN. Account name is not verified in this sandbox.</span>}
            </label>
          </div>
          <div className="mt-3 rounded-[var(--radius-input)] border bg-surface p-3 text-sm">
            {quoting && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Fetching a USDC/NGN rate…</p>}
            {!quoting && quote && (
              <>
                <p className="font-medium">{usd(quote.usdc)} test USDC → about {naira(quote.ngn)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Rate {quote.rate.toLocaleString("en-NG", { maximumFractionDigits: 2 })} NGN per USDC · {quote.sourceLabel}{quote.fallback ? " · fallback" : ""}</p>
                <p className="mt-1 text-xs text-muted-foreground">Indicative only — not a guaranteed payout quote.</p>
              </>
            )}
            {!quoting && !quote && usdc > 0 && <p className="text-muted-foreground">Could not load a rate.</p>}
          </div>
          <button type="button" data-testid="confirm-sandbox-payout" disabled={!valid || busy || !wallet.connected} onClick={() => void confirm()}
            className="mt-3 inline-flex min-h-11 items-center rounded-full bg-ink px-4 text-sm text-on-dark disabled:opacity-40">
            {busy ? "Sending USDC…" : wallet.connected ? "Confirm sandbox payout" : "Connect a wallet to continue"}
          </button>
          {shown.length > 0 && (
            <ul className="mt-4 grid gap-2" data-testid="payout-list">
              {shown.map((p) => (
                <li key={p.id} className="rounded-[var(--radius-input)] border bg-surface p-3 text-sm">
                  <p className="font-medium">{usd(p.usdc)} → {naira(p.ngn)} · {p.status === "paid" ? "Paid (sandbox)" : p.status === "failed" ? "Failed" : "Pending"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{p.bankName} · {p.accountNumber} · memo {p.memo}</p>
                  {p.tx && <p className="mt-1 text-xs">On-chain: <TxLink signature={p.tx} /></p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
