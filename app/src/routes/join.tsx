import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, Wallet } from "lucide-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Logo, usd } from "@/components/tethran/ui";
import { useExternalWallet } from "@/components/app/ConnectWallet";
import { decodeContract, importSharedContract } from "@/solana/share";
import { samePubkey } from "@escrow";
import { shortAddress } from "@/wallet/external";
import type { StoredContract } from "@/solana/store";

export const Route = createFileRoute("/join")({
  validateSearch: (raw: Record<string, unknown>): { c?: string } => (typeof raw["c"] === "string" ? { c: raw["c"] } : {}),
  head: () => ({ meta: [{ title: "Open a contract — Tethran" }, { name: "description", content: "Open a Tethran escrow contract that someone shared with you, using your own Solana wallet." }] }),
  component: JoinPage,
});

function roleOf(c: StoredContract, address: string | null): "client" | "freelancer" | "arbiter" | null {
  if (!address) return null;
  if (samePubkey(address, c.client)) return "client";
  if (samePubkey(address, c.provider)) return "freelancer";
  if (samePubkey(address, c.arbiter)) return "arbiter";
  return null;
}

function JoinPage() {
  const { c } = Route.useSearch();
  const w = useExternalWallet();
  const modal = useWalletModal();
  const [contract, setContract] = useState<StoredContract | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!c) { setError("This link has no contract in it."); return; }
    try { setContract(importSharedContract(decodeContract(c))); } catch (e) { setError((e as Error).message); }
  }, [c]);
  const role = contract ? roleOf(contract, w.address) : null;
  const m = contract?.milestones[0];
  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <div className="mx-auto max-w-lg">
        <Link to="/"><Logo /></Link>
        {error ? <p role="alert" className="mt-16 text-center text-lg">{error}</p> : !contract || !m ? <div className="mt-10 h-72 animate-pulse rounded-[var(--radius-sheet)] bg-line" aria-busy="true" /> : (
          <div className="mt-8 rounded-[var(--radius-sheet)] border bg-surface p-6 shadow-soft" data-testid="join-card">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">Escrow contract · Solana devnet</p>
            <h1 className="mt-2 text-3xl">{contract.title}</h1>
            <p className="mt-3 font-display text-5xl font-semibold tracking-[-0.04em]">{usd(contract.milestones.reduce((a, x) => a + x.amountUsd, 0))}<span className="ml-2 text-base font-normal text-muted-foreground">test USDC</span></p>
            <p className="mt-3 text-sm text-muted-foreground">Done when: {m.criteria || "—"}</p>
            <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t pt-4 text-sm">
              <dt className="text-muted-foreground">Client</dt><dd>{contract.clientName} <span className="font-mono text-xs text-muted-foreground">{shortAddress(contract.client)}</span></dd>
              <dt className="text-muted-foreground">Freelancer</dt><dd>{contract.providerName} <span className="font-mono text-xs text-muted-foreground">{shortAddress(contract.provider)}</span></dd>
              <dt className="text-muted-foreground">Arbiter</dt><dd className="font-mono text-xs">{shortAddress(contract.arbiter)}</dd>
            </dl>
            {!w.connected ? (
              <div className="mt-6">
                <p className="text-sm text-muted-foreground">Connect your own wallet. Tethran checks whether you are the client, the freelancer or the arbiter on this contract.</p>
                <button type="button" data-testid="join-connect" onClick={() => modal.setVisible(true)} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm text-on-dark"><Wallet className="size-4" aria-hidden />Connect Phantom or Solflare</button>
              </div>
            ) : (
              <div className="mt-6">
                <p data-testid="join-role" className="flex items-center gap-2 text-sm"><CheckCircle2 className="size-4 text-success" aria-hidden />
                  {role ? <>You are the <span className="font-medium">{role}</span> on this contract.</> : <>This wallet ({shortAddress(w.address ?? "")}) is not a party to this contract. You can view it, but not sign.</>}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {role === "client" && <Link to="/pay/$id" params={{ id: m.invoiceId }} data-testid="join-fund" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm text-on-dark">Review and fund escrow<ArrowUpRight className="size-4" aria-hidden /></Link>}
                  <Link to="/app/milestone/$id" params={{ id: m.id }} data-testid="join-open" className="inline-flex min-h-11 items-center gap-2 rounded-full border px-5 text-sm hover:border-ink">Open the milestone</Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
