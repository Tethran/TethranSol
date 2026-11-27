import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHead } from "@/components/app/AppShell";
import { Card } from "@/components/tethran/ui";

export const Route = createFileRoute("/app/send")({
  head: () => ({ meta: [{ title: "Send — Tethran" }, { name: "description", content: "WDK send is not available on Solana." }] }),
  component: SendReview,
});

function SendReview() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead eyebrow="Wallet" light="Send" title="USDC." />
      <Card>
        <p className="font-medium">Not in this Solana port</p>
        <p className="mt-3 text-sm text-muted-foreground">
          The old Tether WDK send flow (and Sepolia test tokens) is hidden here. To move test USDC, use your Phantom or Solflare wallet, or fund and release a milestone on-chain.
        </p>
        <Link to="/app/wallet" className="mt-4 inline-flex min-h-11 items-center rounded-full border px-4 text-sm hover:border-ink">Back to wallet</Link>
      </Card>
    </div>
  );
}
