import { useNavigate } from "@tanstack/react-router";
import { FlaskConical } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/api";
import { cn } from "@/lib/utils";

export function TryDemoButton({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <button
      data-testid="try-demo"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await api.startDemo();
          toast.success("Demo mode is on", { description: "No Phantom needed. You are the demo client. Fund the invoice to start." });
          if (r.invoiceId) nav({ to: "/app/invoice/$id", params: { id: r.invoiceId } });
          else nav({ to: "/app/dashboard" });
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-dashed px-5 text-sm hover:border-ink disabled:opacity-50",
        size === "lg" ? "min-h-12 px-6" : "min-h-11",
        className,
      )}
    >
      <FlaskConical className="size-4" aria-hidden />
      {busy ? "Starting demo…" : "Try demo"}
    </button>
  );
}
