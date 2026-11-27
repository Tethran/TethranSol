import { Copy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { appPublicOrigin } from "@/solana/env";

export function SharePayLink({ milestoneId, compact = false }: { milestoneId: string; compact?: boolean }) {
  const copy = async (kind: "blink" | "action") => {
    try {
      const links = api.payActionLinks(milestoneId);
      const origin = appPublicOrigin();
      const text = kind === "blink" ? links.blinkUrl : links.actionUrl;
      await navigator.clipboard?.writeText(text);
      const local = origin.includes("localhost") || origin.includes("127.0.0.1");
      toast.success(kind === "blink" ? "Blink pay link copied" : "Action URL copied", {
        description: local && kind === "blink"
          ? "dial.to needs a public HTTPS origin. For local testing, copy the Action URL or set VITE_PUBLIC_URL to a tunnel."
          : "Open in a Blink client (Phantom, or dial.to) to fund escrow from a wallet.",
      });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <div className={compact ? "flex flex-wrap gap-2" : "grid gap-2"} data-testid="share-pay-link">
      <button type="button" onClick={() => void copy("blink")}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-sm text-on-dark">
        <Copy className="size-4" aria-hidden />Share pay link
      </button>
      <button type="button" onClick={() => void copy("action")}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm hover:border-ink">
        <Link2 className="size-4" aria-hidden />Copy Action URL
      </button>
      {!compact && (
        <p className="text-xs text-muted-foreground">
          The Blink link opens on dial.to (`?action=solana-action:…`). It builds a <span className="font-medium">create_and_fund</span> transaction for the payer's wallet. dial.to cannot reach localhost — use a public HTTPS URL, or test the Action URL against this app.
        </p>
      )}
    </div>
  );
}
