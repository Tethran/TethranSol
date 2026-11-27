import { programExplorerUrl, programId } from "@/lib/program";

export function ProgramFooter({ dark = false }: { dark?: boolean }) {
  const id = programId();
  const href = programExplorerUrl();
  return (
    <p className={dark ? "font-mono text-xs text-muted-dark break-all" : "font-mono text-xs text-muted-foreground break-all"}>
      Program{" "}
      <a href={href} target="_blank" rel="noreferrer" className={dark ? "underline hover:text-on-dark" : "underline hover:text-ink"}>
        {id}
      </a>
      {" · "}
      <a href={href} target="_blank" rel="noreferrer" className={dark ? "underline hover:text-on-dark" : "underline hover:text-ink"}>
        Solana Explorer
      </a>
    </p>
  );
}
