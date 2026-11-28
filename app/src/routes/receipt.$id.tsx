import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/api";
import { Object3D } from "@/components/tethran/Object3D";
import { Details, Logo, PillButton, Ticket, usd } from "@/components/tethran/ui";
import type { Receipt } from "@/api/types";
import { AccountLink, TxLink } from "@/components/app/TxLink";
import { ProgramFooter } from "@/components/app/ProgramFooter";
import { invoiceNumber } from "@/lib/program";

export const Route = createFileRoute("/receipt/$id")({
  head: ({ params }) => ({
    meta: [
      { title: "Milestone receipt — Tethran" },
      { name: "description", content: "A shareable on-chain milestone receipt: amount, fee, parties, verdict hash and the release transaction." },
      { property: "og:title", content: "Tethran milestone receipt" },
      { property: "og:description", content: "Verify amount, net payout, platform fee, parties and the delivery verdict hash on Solana." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Tethran milestone receipt" },
    ],
  }),
  component: ReceiptPage,
});

function ReceiptPage() {
  const { id } = Route.useParams();
  const [r, setR] = useState<Receipt | null | undefined>(undefined);
  const [v, setV] = useState<"idle" | "checking" | "valid" | "invalid">("idle");
  useEffect(() => { api.getReceipt(id).then(setR); }, [id]);
  useEffect(() => {
    if (r?.milestoneTitle) document.title = `${r.milestoneTitle} receipt — Tethran`;
  }, [r]);
  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <div className="mx-auto max-w-3xl">
        <Link to="/"><Logo /></Link>
        {r === undefined ? <div className="mt-12 h-80 animate-pulse rounded-[var(--radius-card)] bg-line" aria-busy="true" />
        : r === null ? <p className="mt-16 text-center text-lg">No receipt with this ID. Check the link, or open it from a wallet that funded this milestone.</p>
        : (
          <>
            <h1 className="display-section mt-12"><span className="weight-light">Invoice</span> receipt.</h1>
            {r.disputed ? (
              <p data-testid="disputed-badge" className="mt-4 inline-flex items-center rounded-full border border-danger/40 bg-danger/10 px-3 py-1 text-sm font-medium">Disputed, settled 2-of-3</p>
            ) : null}
            <Ticket className="mt-8"
              main={
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">Invoice {r.tokenId && r.tokenId !== "PDA" ? r.tokenId : invoiceNumber(r.milestoneHex, r.tokenId)}</p>
                  <p className="mt-4 text-2xl font-medium">{r.milestoneTitle}</p>
                  {r.disputed ? <p data-testid="disputed-badge-ticket" className="mt-3 inline-flex items-center rounded-full border border-danger/40 bg-danger/10 px-3 py-1 text-xs font-medium">Disputed, settled 2-of-3</p> : null}
                  <p className="mt-6 font-display text-6xl font-semibold tracking-[-0.05em]">{usd(r.amount)}</p>
                  <p className="mt-2 text-sm text-muted-foreground" data-testid="receipt-breakdown">Gross {usd(r.amount)} · Fee {usd(r.platformFee ?? 0)} · Net {usd(r.net ?? (r.amount - (r.platformFee ?? 0)))}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{r.timestamp ? new Date(r.timestamp).toLocaleString() : r.date} · {r.network}</p>
                  {(r.provider || r.holder || r.client) && (
                    <p className="mt-4 text-sm text-muted-foreground">
                      { (r.provider || r.holder) ? <>Bill from <span className="font-mono text-ink">{r.provider ?? r.holder}</span></> : null }
                      { (r.provider || r.holder) && r.client ? <span> · </span> : null }
                      { r.client ? <>Bill to <span className="font-mono text-ink">{r.client}</span></> : null }
                    </p>
                  )}
                </div>
              }
              stub={<div className="flex h-full items-center justify-center"><div className="animate-seal"><Object3D name="receipt" className="size-36" decorative /></div></div>}
            />
            <div className="mt-6 flex flex-wrap items-center gap-4" aria-live="polite">
              <PillButton variant="ink" disabled={v === "checking"} onClick={async () => { setV("checking"); const res = await api.verifyReceipt(r.id); setV(res.valid ? "valid" : "invalid"); }}>{v === "checking" ? "Checking…" : "Verify on-chain"}</PillButton>
              {v === "checking" && <Loader2 className="size-5 animate-spin" aria-hidden />}
              {v === "valid" && <span className="flex items-center gap-2 rounded-full bg-lime px-4 py-2 text-lime-ink animate-lime-pulse"><CheckCircle2 className="size-4" aria-hidden />Matches the Receipt PDA on Solana</span>}
              {v === "invalid" && <span className="text-danger">This receipt doesn't match. Don't trust it.</span>}
            </div>
            <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck className="size-4" aria-hidden />On-chain invoice for completed work: amounts, parties and verdict hash. No personal data is stored on the program.</p>
            <div className="mt-6">
              <Details rows={[
                ["Invoice number", r.tokenId && r.tokenId !== "PDA" ? r.tokenId : invoiceNumber(r.milestoneHex, r.tokenId)],
                ["Gross", usd(r.amount)],
                ["Platform fee (5%)", usd(r.platformFee ?? 0)],
                ["Net to freelancer", usd(r.net ?? (r.amount - (r.platformFee ?? 0)))],
                ...(r.client ? [["Bill to (client)", r.client] as [string, string]] : []),
                ...(r.provider || r.holder ? [["Bill from (freelancer)", r.provider ?? r.holder ?? ""] as [string, string]] : []),
                ["Network", r.network],
                ["Released", r.timestamp ? new Date(r.timestamp).toLocaleString() : r.date],
                ...(r.disputed != null ? [["Disputed", r.disputed ? "Yes" : "No"] as [string, string]] : []),
                ...(r.onTime != null ? [["On time", r.onTime ? "Yes" : "No"] as [string, string]] : []),
              ]} />
            </div>
            {r.txHash && <p className="mt-3 text-sm">Release transaction: <TxLink signature={r.txHash} /></p>}
            {r.client && <p className="mt-1 text-sm">Client: <AccountLink address={r.client} /></p>}
            {(r.provider || r.holder) && <p className="mt-1 text-sm">Freelancer: <AccountLink address={r.provider ?? r.holder ?? ""} /> · <Link to="/u/$wallet" params={{ wallet: r.provider ?? r.holder ?? "" }} className="underline">Reputation</Link></p>}
            {r.verdictHash && (
              <p className="mt-3 text-sm">Verdict hash <Link to="/verdict/$hash" params={{ hash: r.verdictHash }} className="font-mono underline break-all">{r.verdictHash}</Link></p>
            )}
            {r.milestoneHex && <p className="mt-2 font-mono text-xs text-muted-foreground break-all">Milestone id {r.milestoneHex}</p>}
            <div className="mt-12"><ProgramFooter /></div>
          </>
        )}
      </div>
    </main>
  );
}
