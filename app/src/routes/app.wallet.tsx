import { createFileRoute } from "@tanstack/react-router";
import { ArrowDownLeft, ArrowUpRight, Coins, Wallet } from "lucide-react";
import { useRef, useState } from "react";
import { airdropSol } from "@/solana/airdrop";
import { toast } from "sonner";
import { api, WALLET_USERS, type WalletUser } from "@/api";
import { PageHead } from "@/components/app/AppShell";
import { CashOutNaira } from "@/components/app/CashOutNaira";
import { PollarWallet } from "@/components/app/PollarWallet";
import { TxLink } from "@/components/app/TxLink";
import { Async, useApi } from "@/components/app/demo-state";
import { Card, SimTag, usd } from "@/components/tethran/ui";
import { useExternalWallet } from "@/components/app/ConnectWallet";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/wallet")({
  head: () => ({ meta: [{ title: "Wallet — Tethran" }, { name: "description", content: "Your connected Solana wallet: test USDC balance, faucet, activity, and a placeholder to cash out to naira." }] }),
  component: WalletPage,
});

const newKey = () => `topup-${crypto.randomUUID()}`;

function WalletPage() {
  const ext = useExternalWallet();
  const who: WalletUser = "client";
  const balance = useApi(["wallet-balance", who, ext.address ?? ""], () => api.walletBalance(who));
  const activity = useApi(["wallet-activity", who], () => api.walletActivity(who));
  const [amount, setAmount] = useState("100");
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  const [solBusy, setSolBusy] = useState(false);
  const sol = { busy: solBusy, set: setSolBusy };
  const add = async () => {
    const usdAmount = Number(amount);
    if (!(usdAmount >= 1)) return;
    setBusy(true);
    try {
      const r = await api.addFunds(who, usdAmount, key.current);
      key.current = newKey();
      toast.success(`Minted ${usd(usdAmount)} test USDC`, {
        description: "Faucet tokens from the program. Not real money. You still need a little SOL for fees.",
        action: r.explorer ? { label: "Explorer", onClick: () => window.open(r.explorer, "_blank") } : undefined,
      });
      await Promise.all([balance.refetch(), activity.refetch()]);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const person = WALLET_USERS.find((u) => u.role === who)!;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead eyebrow="Solana wallet" light="Your" title="wallet." />
      <p className="mb-6 flex items-start gap-2 rounded-[var(--radius-input)] border border-dashed border-progress bg-progress/10 p-3 text-sm">
        <Wallet className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span><span className="font-medium">Wallet.</span> Balances are test USDC on Solana ({ext.cluster}). Not real money. Connect Phantom or Solflare (or sign in with Pollar below), then mint test USDC from the faucet.</span>
      </p>
      <div className="grid gap-6 grid-cols-1 md:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between"><h2 className="text-xl">Balance</h2></div>
          <p className="mt-4 font-display text-5xl font-semibold tracking-[-0.04em]" data-testid="wallet-balance">
            {balance.isPending ? "…" : balance.data === null || balance.data === undefined ? "unavailable" : usd(balance.data)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">test USDC · {ext.address ? `${ext.address.slice(0, 4)}…${ext.address.slice(-4)}` : person.name}</p>
          <p className="mt-4 text-sm text-muted-foreground">Payouts for your work arrive here when a milestone is released on-chain. You can also fund a milestone from this wallet when you are the client.</p>
        </Card>
        <Card>
          <div className="flex items-center justify-between"><h2 className="text-xl">Get test USDC</h2></div>
          <label className="mt-4 grid gap-1.5 text-sm font-medium">Amount in dollars
            <input aria-label="Amount to add" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/[^\d.]/g, "")); key.current = newKey(); }}
              className="h-12 w-full rounded-[var(--radius-input)] border bg-background px-4 font-mono focus:border-ink focus:outline-none" />
          </label>
          <button data-testid="add-funds" disabled={busy || !(Number(amount) >= 1) || !ext.connected} onClick={add}
            className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-on-dark disabled:opacity-40">
            <Coins className="size-4" aria-hidden />{busy ? "Minting…" : `Mint ${Number(amount) >= 1 ? usd(Number(amount)) : ""} test USDC`}
          </button>
          <p className="mt-2 text-xs text-muted-foreground">On-chain faucet: type any amount. 1 USD = 1 test USDC (6 decimals). Free test tokens with no value. You need a little SOL in the same wallet to pay the network fee.</p>
          <button data-testid="airdrop-sol" disabled={!ext.connected || sol.busy} onClick={async () => {
            sol.set(true);
            try { const sig = await airdropSol(ext.address!); toast.success("1 devnet SOL requested", { description: `Transaction ${sig.slice(0, 8)}…` }); }
            catch (e) { toast.error((e as Error).message, { action: { label: "Open faucet", onClick: () => window.open("https://faucet.solana.com", "_blank") } }); }
            finally { sol.set(false); }
          }} className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-full border px-5 text-sm hover:border-ink disabled:opacity-40">{sol.busy ? "Requesting…" : "Get devnet SOL for fees"}</button>
        </Card>
      </div>
      <section className="mt-8 grid gap-4">
        <PollarWallet />
        <CashOutNaira />
      </section>
      <section className="mt-8">
        <h2 className="text-2xl">Recent activity</h2>
        <Async q={activity} rows={2} isEmpty={(v) => v.length === 0} empty={<p className="mt-3 text-sm text-muted-foreground">Nothing yet. Mint test USDC, fund a milestone or receive a payout.</p>}>
          {(items) => (
            <ul className="mt-4 grid gap-2" data-testid="wallet-activity">
              {items.map((i, k) => (
                <li key={k} className="flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border bg-surface p-3 text-sm">
                  {i.direction === "in" ? <ArrowDownLeft className="size-4 text-success" aria-hidden /> : <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden />}
                  <span className="flex-1">{i.detail}{i.simulated && <SimTag className="ml-2" />}<span className="block text-xs text-muted-foreground">{i.at.slice(0, 16).replace("T", " ")}{i.txHash && <> · <TxLink signature={i.txHash} /></>}</span></span>
                  <span className={cn("font-mono", i.direction === "in" ? "text-success" : "")}>{i.direction === "in" ? "+" : "−"}{usd(i.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Async>
      </section>
    </div>
  );
}
