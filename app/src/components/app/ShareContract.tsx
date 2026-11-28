import { Copy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";

/** Copies the contract link: carries the agreement so the freelancer, client or arbiter can open it with their own wallet. */
export function ShareContract({ milestoneId, compact = false }: { milestoneId: string; compact?: boolean }) {
  return (
    <div className={compact ? "flex flex-wrap items-center gap-2" : "grid gap-2"} data-testid="share-contract">
      <button type="button" onClick={async () => {
        try {
          const url = await api.contractShareLink(milestoneId);
          await navigator.clipboard?.writeText(url);
          toast.success("Contract link copied", { description: "Send it to the other person. They open it, connect their own wallet, and see this contract." });
        } catch (e) { toast.error((e as Error).message); }
      }} className="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm hover:border-ink">
        <Link2 className="size-4" aria-hidden /><Copy className="size-3.5" aria-hidden />Copy contract link
      </button>
      {!compact && <p className="text-xs text-muted-foreground">Share this with the freelancer, the client and the arbiter. The link holds the agreement (title, amount, criteria, wallet addresses) and never any key.</p>}
    </div>
  );
}
