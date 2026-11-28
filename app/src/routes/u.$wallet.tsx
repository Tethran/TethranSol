import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api } from "@/api";
import { Logo, usd } from "@/components/tethran/ui";
import { AccountLink } from "@/components/app/TxLink";
import type { Receipt } from "@/api/types";
import type { ReputationBadge } from "@market";
import { shortAddress } from "@/wallet/external";

export const Route = createFileRoute("/u/$wallet")({
  head: ({ params }) => ({
    meta: [
      { title: `Reputation · ${params.wallet.slice(0, 4)}… — Tethran` },
      { name: "description", content: "On-chain receipt reputation for a Solana wallet: jobs completed, total earned, disputes, on-time rate." },
      { property: "og:title", content: `Tethran reputation · ${params.wallet.slice(0, 8)}…` },
    ],
  }),
  component: ProfilePage,
});

export function ProfilePage() {
  const { wallet } = Route.useParams();
  const [data, setData] = useState<{ badge: ReputationBadge; receipts: Receipt[]; earned: number } | null | undefined>(undefined);
  useEffect(() => {
    api.getReputation(wallet).then(setData).catch(() => setData(null));
  }, [wallet]);
  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <div className="mx-auto max-w-3xl">
        <Link to="/"><Logo /></Link>
        <h1 className="mt-10 text-4xl"><span className="weight-light">Freelancer</span> reputation.</h1>
        <p className="mt-3 font-mono text-sm break-all"><AccountLink address={wallet} /> · {shortAddress(wallet)}</p>
        {data === undefined && <div className="mt-8 h-40 animate-pulse rounded-[var(--radius-card)] bg-line" />}
        {data === null && <p className="mt-8">Could not load receipts for this wallet.</p>}
        {data && (
          <>
            <div className="mt-8 grid gap-3 sm:grid-cols-4">
              <Stat label="Badge" value={`${data.badge.label} · ${data.badge.score}`} />
              <Stat label="Jobs completed" value={String(data.badge.jobs)} />
              <Stat label="Total earned" value={usd(data.earned)} />
              <Stat label="On time" value={`${data.badge.jobs ? Math.round(data.badge.onTimeRate * 100) : 0}% · ${data.badge.disputes} disputed`} />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Score is computed from Receipt PDAs for this provider: jobs, on-time rate, disputes, and earnings. It is not a credit score.</p>
            <ul className="mt-8 grid gap-3">
              {data.receipts.length === 0 && <li className="text-muted-foreground">No receipts yet for this wallet.</li>}
              {data.receipts.map((r) => (
                <li key={r.id}>
                  <Link to="/receipt/$id" params={{ id: r.milestoneHex ?? r.id }} className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border bg-surface p-4 hover:border-ink">
                    <span>
                      <span className="block font-medium">{r.milestoneTitle && r.milestoneTitle !== "Completed job" && r.milestoneTitle !== "On-chain milestone" ? r.milestoneTitle : (r.date || "Receipt")}</span>
                      <span className="text-sm text-muted-foreground">{r.date ? `${r.date} · ` : ""}{r.disputed ? "Had a dispute · " : ""}{r.onTime === false ? "Late" : "On time"}</span>
                    </span>
                    <span className="font-mono">{usd(r.net ?? r.amount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius-card)] border bg-surface p-4">
      <p className="font-mono text-[0.68rem] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-medium">{value}</p>
    </div>
  );
}
