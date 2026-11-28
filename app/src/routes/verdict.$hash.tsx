import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api } from "@/api";
import { Logo } from "@/components/tethran/ui";

export const Route = createFileRoute("/verdict/$hash")({
  head: ({ params }) => ({
    meta: [
      { title: "Delivery verdict — Tethran" },
      { name: "description", content: "Off-chain AI delivery verdict. The SHA-256 of this document is stored on the Receipt PDA." },
      { property: "og:title", content: `Verdict ${params.hash.slice(0, 8)}…` },
    ],
  }),
  component: VerdictPage,
});

export function VerdictPage() {
  const { hash } = Route.useParams();
  const [row, setRow] = useState<{ hash: string; milestoneId: string; payload: Record<string, unknown>; createdAt: string } | null | undefined>(undefined);
  useEffect(() => { api.getVerdict(hash, "hash").then(setRow); }, [hash]);
  const v = row?.payload;
  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <div className="mx-auto max-w-3xl">
        <Link to="/"><Logo /></Link>
        <h1 className="mt-10 text-4xl"><span className="weight-light">Delivery</span> verdict.</h1>
        <p className="mt-3 font-mono text-xs break-all text-muted-foreground">{hash}</p>
        {row === undefined && <div className="mt-8 h-40 animate-pulse rounded-[var(--radius-card)] bg-line" />}
        {row === null && <p className="mt-8">No stored verdict with this hash.</p>}
        {v && (
          <div className="mt-8 rounded-[var(--radius-card)] border bg-surface p-6">
            <p className="text-sm text-muted-foreground">{String(v["summary"] ?? "")}</p>
            <p className="mt-3 text-sm">Outcome <strong>{String(v["outcome"] ?? "")}</strong> · confidence {String(v["confidence"] ?? "")} · {String(v["agentMode"] ?? "")}{v["error"] ? ` · ${String(v["error"])}` : ""}</p>
            <ul className="mt-4 grid gap-2">
              {Array.isArray(v["checks"]) && (v["checks"] as { criterion: string; status: string; reason: string }[]).map((c, i) => (
                <li key={i} className="text-sm"><span className="font-mono text-xs uppercase">{c.status}</span> — {c.criterion}<span className="block text-muted-foreground">{c.reason}</span></li>
              ))}
            </ul>
            {typeof v["githubUrl"] === "string" && v["githubUrl"] && <p className="mt-4 text-sm">GitHub: <a className="underline break-all" href={String(v["githubUrl"])}>{String(v["githubUrl"])}</a></p>}
            {typeof v["liveUrl"] === "string" && v["liveUrl"] && <p className="text-sm">Live: <a className="underline break-all" href={String(v["liveUrl"])}>{String(v["liveUrl"])}</a></p>}
          </div>
        )}
      </div>
    </main>
  );
}
