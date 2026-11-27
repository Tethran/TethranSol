import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { PageHead } from "@/components/app/AppShell";
import { Card } from "@/components/tethran/ui";

export const Route = createFileRoute("/app/operator")({
  head: () => ({ meta: [{ title: "Operator console — Tethran" }, { name: "description", content: "The operator vault is not part of the Solana demo." }] }),
  component: Operator,
});

function Operator() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead eyebrow="Operator" light="Vault" title="console." />
      <Card>
        <p className="flex items-center gap-2 font-medium"><ShieldCheck className="size-5" aria-hidden />Not in this Solana port</p>
        <p className="mt-3 text-sm text-muted-foreground">
          The Ethereum operator vault (spending caps, allowlists, policy co-signing) is stubbed for the hackathon.
          On Solana, <span className="font-medium text-foreground">release already pays the freelancer directly</span> and sends the 5% fee to the earnings account.
        </p>
        <p className="mt-3 text-sm text-muted-foreground">Use the milestone page to approve, dispute, release or refund. Earnings still show the fee account.</p>
        <Link to="/app/earnings" className="mt-4 inline-flex min-h-11 items-center rounded-full border px-4 text-sm hover:border-ink">View earnings</Link>
      </Card>
    </div>
  );
}
