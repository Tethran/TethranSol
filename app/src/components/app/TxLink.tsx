import { ArrowUpRight } from "lucide-react";
import { api } from "@/api";
import { shortAddress } from "@escrow";
import { cn } from "@/lib/utils";

export function TxLink({ signature, label, className }: { signature: string; label?: string; className?: string }) {
  const href = api.explorerFor(signature);
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-center gap-1 font-mono text-xs underline-offset-2 hover:underline", className)}>
      {label ?? `${signature.slice(0, 8)}…${signature.slice(-6)}`}
      <ArrowUpRight className="size-3" aria-hidden />
      <span className="sr-only">Open in Solana Explorer</span>
    </a>
  );
}

export function AccountLink({ address, className }: { address: string; className?: string }) {
  const href = api.accountExplorer(address);
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-center gap-1 font-mono text-xs underline-offset-2 hover:underline", className)}>
      {shortAddress(address)}
      <ArrowUpRight className="size-3" aria-hidden />
    </a>
  );
}
