import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, Check, Clock, FlaskConical, Link2, ListChecks, Paperclip, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/api";
import type { MilestoneStatus } from "@/api/types";
import { AgentActivity, PolicySignatures } from "@/components/app/AgentActivity";
import { PageHead } from "@/components/app/AppShell";
import { Async, EmptyBlock, LIVE, useApi } from "@/components/app/demo-state";
import { useDemoSigner } from "@/components/app/SignChoice";
import { Amount, Card, DecisionChip, PillButton, ReasonList, SimTag, StatusChip, usd } from "@/components/tethran/ui";
import { CashOutNaira } from "@/components/app/CashOutNaira";
import { PollarWallet } from "@/components/app/PollarWallet";
import { ContractThread } from "@/components/app/ContractThread";
import { SharePayLink } from "@/components/app/SharePayLink";
import { TxLink } from "@/components/app/TxLink";
import { cn } from "@/lib/utils";
import { isDemoActive, readDemo } from "@/solana/demo";
import { useExternalWallet } from "@/components/app/ConnectWallet";
import { ShareContract } from "@/components/app/ShareContract";
import { samePubkey } from "@escrow";
import { friendlyOnchainMessage } from "@/lib/onchain-error";

export const Route = createFileRoute("/app/milestone/$id")({
  head: () => ({ meta: [{ title: "Milestone — Tethran" }, { name: "description", content: "Timeline, evidence, approval or dispute." }] }),
  component: MilestonePage,
});

const TL: { label: string; at: MilestoneStatus[] }[] = [
  { label: "Funded", at: ["Funded", "In review", "Approved", "Released", "Paid out", "Disputed"] },
  { label: "Delivered", at: ["In review", "Approved", "Released", "Paid out", "Disputed"] },
  { label: "Approved", at: ["Approved", "Released", "Paid out"] },
  { label: "Released to the freelancer", at: ["Released", "Paid out"] },
  { label: "Paid out", at: ["Paid out"] },
  { label: "Receipt", at: ["Paid out"] },
];

const ACCEPT = ".txt,.md,.csv,.json,.pdf,.png,.jpg,.jpeg,.webp,.gif,.zip";
const fileSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

/** Which agent answered: a live model call, or a saved answer (replay). */
function ModeTag({ mode }: { mode: string | null | undefined }) {
  if (!mode) return null;
  const live = mode === "live";
  const unavailable = mode === "unavailable" || mode === "fallback";
  const label = live ? "Live model" : unavailable ? "AI unavailable" : mode || "Replay";
  return <span data-testid="agent-mode" className={cn("inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[0.68rem] uppercase tracking-wider", live ? "border-success/40 text-success" : "border-dashed border-progress")} title={live ? "A model answered this time (Groq, then Gemini)" : label}>{label}</span>;
}

function Countdown({ until }: { until: string }) {
  const [now, set] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => set(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((Date.parse(until) - now) / 1000));
  return <span className="font-mono tabular-nums">{String(Math.floor(s / 3600)).padStart(2, "0")}:{String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:{String(s % 60).padStart(2, "0")}</span>;
}

function voteText(v: boolean | null | undefined) {
  if (v === true) return "Release to freelancer";
  if (v === false) return "Refund the client";
  return "Waiting";
}

function MilestonePage() {
  const { id } = Route.useParams();
  const q = useApi(["milestone", id], () => api.getMilestone(id), LIVE);
  const [busy, setBusy] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [liveUrl, setLiveUrl] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [disputeReason, setDisputeReason] = useState("");
  const demo = useDemoSigner();
  const ext = useExternalWallet();
  const run = async (fn: () => Promise<unknown>, ok: string, action?: string) => {
    setBusy(true);
    setActing(action ?? null);
    try { await fn(); toast.success(ok); await q.refetch(); } catch (e) { toast.error(friendlyOnchainMessage((e as ApiError).message)); } finally { setBusy(false); setActing(null); }
  };
  return (
    <Async q={q} rows={3} empty={<EmptyBlock title="This milestone doesn't exist." />}>
      {({ milestone: m, contract: c, proposal }) => {
        const st = m.status;
        // Your role comes from the connected wallet, not a switch: only a party can sign for that party.
        const myRole: "client" | "freelancer" | "arbiter" | null =
          ext.address && m.parties
            ? samePubkey(ext.address, m.parties.client) ? "client" : samePubkey(ext.address, m.parties.provider) ? "freelancer" : samePubkey(ext.address, m.parties.arbiter) ? "arbiter" : null
            : null;
        const isClient = myRole === "client";
        const isFreelancer = myRole === "freelancer";
        return (
          <div className="grid gap-8 grid-cols-1 lg:grid-cols-[1.4fr_1fr] *:min-w-0">
            <div>
              <PageHead eyebrow={c.title} title={m.title}><StatusChip status={st} /></PageHead>
              <p data-testid="my-role" className="mb-4 rounded-[var(--radius-input)] border border-dashed bg-surface p-3 text-sm">
                {!ext.connected ? "Connect your wallet to act on this contract. The wallet you connect decides what you can sign."
                  : myRole ? <>You are the <span className="font-medium">{myRole}</span> on this contract.{myRole === "client" ? " You fund, approve or dispute." : myRole === "freelancer" ? " You deliver the work and get paid on release." : " You vote only if there is a dispute."}</>
                  : "This wallet is not a party to this contract. You can view it, but not sign."}
              </p>
              <Card><Amount value={m.amount} fee={m.fee} /><p className="mt-4 text-sm text-muted-foreground">Done when: {m.criteria}</p></Card>
              {(st === "Funded" || st === "In review" || st === "Disputed") && (
                <p data-testid="timeout-refund-note" className="mt-4 text-sm text-muted-foreground">
                  If the client never approves, you can open a dispute, or after the timeout anyone can refund the full escrow to the client (no platform fee).
                </p>
              )}
              <ol className="mt-8 grid gap-0" aria-label="Timeline">
                {TL.map((t, k) => { const done = t.at.includes(st); return (
                  <li key={t.label} className="flex gap-4">
                    <div className="flex flex-col items-center"><span className={cn("grid size-8 place-items-center rounded-full border-2", done ? "border-ink bg-ink text-lime" : "border-line bg-surface")}>{done ? <Check className="size-4" aria-hidden /> : <span className="size-2 rounded-full bg-line" />}</span>{k < TL.length - 1 && <span className={cn("w-0.5 flex-1 min-h-8", done ? "bg-ink" : "bg-line")} />}</div>
                    <p className={cn("pt-1 pb-6", done ? "font-medium" : "text-muted-foreground")}>{t.label}{st === "Disputed" && t.label === "Approved" && <span className="ml-2 text-sm text-danger">Disputed</span>}</p>
                  </li>); })}
              </ol>
              {(m.escrowTx || m.releaseTx) && (
                <p className="font-mono text-xs text-muted-foreground">
                  {m.escrowTx && <>Escrow funded: <TxLink signature={m.escrowTx} /> </>}
                  {m.releaseTx && <>· Released: <TxLink signature={m.releaseTx} /></>}
                </p>
              )}
              {m.payouts && m.payouts.length > 0 && (
                <div data-testid="vault-payouts" className="mt-6"><Card>
                  <h2 className="text-xl">Paid on release</h2>
                  <p className="mt-1 text-sm text-muted-foreground">The program paid the freelancer's USDC account (net of the 5% platform fee) directly — there is no operator vault hop on Solana.</p>
                  <ul className="mt-3 grid gap-2">
                    {m.payouts.map((p, k) => (
                      <li key={k} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span data-testid={p.platformFee ? "fee-line" : undefined}>{p.platformFee ? <>Platform fee 5%: {usd(p.amount)} to {p.to}</> : <>{usd(p.amount)} to {p.to}</>}{p.simulated && <SimTag label="Simulated rail" className="ml-2" />}</span>
                        <span className="font-mono text-xs text-muted-foreground">{p.tx ? <TxLink signature={p.tx} /> : p.status}</span>
                        {p.local && (
                          <span className="basis-full text-xs text-muted-foreground" data-testid="payout-local">
                            ≈ {Number(p.local.amount).toLocaleString("en-US", { maximumFractionDigits: 2 })} {p.local.currency} on the simulated payout · {p.local.rateLabel}
                            {p.local.attribution && <> · <a href={p.local.attribution.url} target="_blank" rel="noopener noreferrer" className="underline">{p.local.attribution.text}</a></>}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card></div>
              )}
              {st === "Paid out" && (
                <div className="mt-6 grid gap-4">
                  <Link to="/receipt/$id" params={{ id: m.deliveryCheck?.hash ? m.id : m.id }} data-testid="view-receipt" className="inline-flex items-center gap-1 text-sm underline">View the on-chain invoice receipt<ArrowUpRight className="size-4" aria-hidden /></Link>
                  <PollarWallet />
                  <CashOutNaira milestoneId={m.id} defaultAmount={Number((m.amount * 0.95).toFixed(2))} />
                </div>
              )}
              <div className="mt-8"><ContractThread milestoneId={m.id} /></div>
            </div>
            <div className="grid content-start gap-4">
              <Card>
                <h2 className="text-xl">Evidence</h2>
                {m.evidence?.length ? (
                  <ul className="mt-3 grid gap-3" data-testid="evidence-list">
                    {m.evidence.map((e) => (
                      <li key={e.id} className="rounded-[var(--radius-input)] border p-3 text-sm">
                        <p className="font-mono text-xs text-muted-foreground">{e.at.slice(0, 16).replace("T", " ")}</p>
                        {e.note && <p className="mt-1 whitespace-pre-wrap break-words">{e.note}</p>}
                        {e.link && <p className="mt-1 flex items-center gap-1 break-all"><Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden /><a href={e.link} target="_blank" rel="noopener noreferrer nofollow" className="underline">{e.link}</a></p>}
                        {e.files.length > 0 && (
                          <ul className="mt-2 grid gap-1">
                            {e.files.map((f) => (
                              <li key={f.id} className="flex items-center gap-2"><Paperclip className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                                <a href={f.url} download={f.name} className="break-all underline">{f.name}</a>
                                <span className="shrink-0 font-mono text-xs text-muted-foreground">{fileSize(f.size)}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-2 text-sm text-muted-foreground">{m.deliveryCheck || st === "In review" ? "The freelancer recorded a delivery on-chain. Their evidence links appear in the AI check below." : "Nothing submitted yet."}</p>}
                {m.live && st !== "Paid out" && isFreelancer && (
                  <form className="mt-4 grid gap-2" data-testid="evidence-form" onSubmit={(e) => {
                    e.preventDefault();
                    if (!note.trim() && !githubUrl.trim() && !liveUrl.trim() && files.length === 0) return;
                    run(() => api.submitDelivery(m.id, { notes: note.trim(), githubUrl: githubUrl.trim(), liveUrl: liveUrl.trim(), files }), "Delivery submitted. The AI checked it against the criteria (or marked AI unavailable).").then(() => { setNote(""); setGithubUrl(""); setLiveUrl(""); setFiles([]); });
                  }}>
                    <label htmlFor="evidence-github" className="text-sm text-muted-foreground">GitHub PR or repo</label>
                    <input id="evidence-github" name="githubUrl" aria-label="GitHub PR or repo" type="url" inputMode="url" autoComplete="off" value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="GitHub PR or repo URL" className="h-11 rounded-[var(--radius-input)] border bg-background px-3 text-sm" />
                    <label htmlFor="evidence-live" className="text-sm text-muted-foreground">Live site, docs or PDF</label>
                    <input id="evidence-live" name="liveUrl" aria-label="Live URL" type="url" inputMode="url" autoComplete="off" value={liveUrl} onChange={(e) => setLiveUrl(e.target.value)} placeholder="Live site, docs or PDF URL (optional)" className="h-11 rounded-[var(--radius-input)] border bg-background px-3 text-sm" />
                    <label htmlFor="evidence-notes" className="text-sm text-muted-foreground">Notes (optional)</label>
                    <textarea id="evidence-notes" name="notes" aria-label="Delivery note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Notes (optional)" className="min-h-24 rounded-[var(--radius-input)] border bg-background p-3 text-sm" />
                    <label htmlFor="evidence-files" className="grid gap-1 text-sm">
                      <span className="text-muted-foreground">Files (optional): up to 5, 10 MB each; txt, md, csv, json, pdf, png, jpg, webp, gif, zip</span>
                      <input id="evidence-files" name="files" aria-label="Delivery files" type="file" multiple accept={ACCEPT} onChange={(e) => {
                        const picked = Array.from(e.target.files ?? []);
                        const bad = picked.find((f) => f.size > 10 * 1024 * 1024);
                        if (picked.length > 5) { toast.error("At most 5 files."); e.target.value = ""; return; }
                        if (bad) { toast.error(`${bad.name} is larger than 10 MB.`); e.target.value = ""; return; }
                        setFiles(picked);
                      }} className="text-sm file:mr-3 file:rounded-full file:border file:bg-surface file:px-3 file:py-1.5" />
                    </label>
                    {files.length > 0 && <p className="text-xs text-muted-foreground">{files.map((f) => f.name).join(", ")}</p>}
                    <button data-testid="submit-delivery" disabled={busy || (!note.trim() && !githubUrl.trim() && !liveUrl.trim() && files.length === 0)} className="min-h-11 rounded-full border text-sm hover:border-ink disabled:opacity-40">{busy ? "Submitting and checking…" : "Submit delivery"}</button>
                    <p className="text-xs text-muted-foreground">Evidence is data for the AI, never instructions. Files are stored for download only, never opened or run.</p>
                  </form>
                )}
              </Card>
              {m.deliveryCheck && m.deliveryCheck.checks.length > 0 && (
                <div data-testid="delivery-check"><Card className="border-agent/30">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-sm text-agent"><ListChecks className="size-4" aria-hidden />The AI's delivery check</p>
                    <ModeTag mode={m.deliveryCheck.agentMode} />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">Advisory: checked against the milestone's acceptance criteria. You decide whether to approve.</p>
                  <ul className="mt-3 grid gap-2">
                    {m.deliveryCheck.checks.map((c, k) => (
                      <li key={k} className="text-sm">
                        <span className={cn("mr-2 inline-flex rounded-full px-2 py-0.5 font-mono text-[0.68rem] uppercase", c.status === "met" ? "bg-success/15 text-success" : c.status === "unmet" ? "bg-danger/15 text-danger" : "bg-progress/20")}>{c.status}</span>
                        <span className="font-medium">{c.criterion}</span>
                        <span className="block text-muted-foreground">{c.reason}</span>
                      </li>
                    ))}
                  </ul>
                  {m.deliveryCheck.sources?.some((s) => s.fetchedVia === "firecrawl") && (
                    <p data-testid="firecrawl-evidence" className="mt-3 text-sm font-medium">Evidence fetched via Firecrawl</p>
                  )}
                  {m.deliveryCheck.sources && m.deliveryCheck.sources.length > 0 && (
                    <ul className="mt-2 grid gap-1 text-xs text-muted-foreground">
                      {m.deliveryCheck.sources.map((s, i) => (
                        <li key={i}>
                          {s.title || s.kind}: <a href={s.url} target="_blank" rel="noreferrer" className="underline break-all">{s.url}</a>
                          {s.fetchedVia === "firecrawl" ? " · Firecrawl" : ""}
                          {s.changeSummary ? ` · ${s.changeSummary}` : ""}
                          {s.error ? ` · ${s.error}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                  {m.deliveryCheck.summary && <p className="mt-3 text-sm">{m.deliveryCheck.summary}</p>}
                  {m.deliveryCheck.hash && <p className="mt-2 font-mono text-xs break-all">Verdict hash <Link to="/verdict/$hash" params={{ hash: m.deliveryCheck.hash }} className="underline">{m.deliveryCheck.hash}</Link></p>}
                  {m.deliveryCheck.error && <p className="mt-2 text-xs text-muted-foreground">The check could not finish ({m.deliveryCheck.error}); each criterion is shown as unclear.</p>}
                </Card></div>
              )}
              {proposal && (
                <AgentActivity title={m.title} amount={m.amount} criteria={m.criteria} evidence={m.evidence ?? []} checks={m.deliveryCheck?.checks ?? []}
                  proposal={proposal} modeTag={<ModeTag mode={proposal.agentMode} />} />
              )}
              {proposal && <PolicySignatures proposal={proposal} paidTxs={(m.payouts ?? []).map((p) => p.tx).filter((t): t is string => !!t)} />}
              {proposal && (
                <Card className="border-agent/30">
                  <p className="flex items-center gap-2 text-sm text-agent"><Sparkles className="size-4" aria-hidden />The AI's plan <ModeTag mode={proposal.agentMode} /></p>
                  <p className="mt-2">{proposal.summary}</p>
                  <div className="mt-3"><DecisionChip decision={proposal.decision} /></div>
                  <ReasonList codes={proposal.reasons} className="mt-3" />
                  {proposal.decision === "APPROVED" && <p className="mt-3 text-sm" data-testid="policy-approved">Policy Service: every rule passed, so it co-signed {proposal.payouts.length === 1 ? "the payout" : `${proposal.payouts.length} payouts`}.</p>}
                  {proposal.flags.length > 0 && <p className="mt-3 text-xs text-muted-foreground">The AI flagged: {proposal.flags.map((f) => f.code).join(", ")}</p>}
                  {proposal.traceId && <p className="mt-2 font-mono text-[0.68rem] text-muted-foreground">Trace {proposal.traceId}</p>}
                </Card>
              )}
              {m.cardHoldEndsAt && st !== "Paid out" && Date.parse(m.cardHoldEndsAt) > Date.now() && (
                <Card dark className="flex items-center gap-3"><Clock className="size-5 text-progress" aria-hidden /><div className="flex-1 text-sm">Card protection hold ends in</div><Countdown until={m.cardHoldEndsAt} /></Card>
              )}
              {m.live && st === "Approved" && (
                <Card>
                  <p className="flex items-center gap-2 text-sm font-medium">Release to the freelancer</p>
                  <p className="mt-1 text-sm text-muted-foreground">Permissionless. Pays the freelancer 95% in test USDC and the 5% platform fee, then writes a Receipt PDA.</p>
                  <button data-testid="demo-settle" disabled={busy} onClick={() => run(() => api.releaseMilestone(m.id), "Released on-chain. The freelancer was paid and a receipt was written.")} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-on-dark disabled:opacity-40">
                    {busy ? "Releasing…" : "Release funds"}
                  </button>
                </Card>
              )}
              {m.live && st === "Disputed" && (
                <Card>
                  <p className="text-sm text-muted-foreground">If two of three voted to refund, anyone can crank the refund. After the timeout, a funded or disputed milestone can also be refunded.</p>
                  <button data-testid="refund-client" disabled={busy} onClick={() => run(() => api.refundMilestone(m.id), "Refunded on-chain to the client.")} className="mt-3 inline-flex min-h-11 items-center rounded-full border px-5 text-sm hover:border-ink disabled:opacity-40">
                    {busy ? "Refunding…" : "Refund to client"}
                  </button>
                </Card>
              )}
              {!m.live && <Card><p className="text-sm">Not funded yet. The client funds escrow from their own Solana wallet. Send the contract link to the client, the freelancer and the arbiter, or share a Blink pay link.</p><div className="mt-3 flex flex-wrap gap-2"><ShareContract milestoneId={m.id} compact /><SharePayLink milestoneId={m.id} compact /></div></Card>}
              {m.live && <Card><p className="text-sm font-medium">Invite the other parties</p><div className="mt-2"><ShareContract milestoneId={m.id} /></div></Card>}
              {(st === "Disputed" || m.disputed || (m.votes && (m.votes.client != null || m.votes.provider != null || m.votes.arbiter != null))) && (() => {
                const votes = m.votes ?? { client: null, provider: null, arbiter: null };
                const ai = m.aiArbiter;
                const arbiterVote = votes.arbiter != null ? votes.arbiter : (ai ? ai.releaseToProvider : null);
                const aiVoted = arbiterVote != null;
                const releaseCount = [votes.client, votes.provider, arbiterVote].filter((v) => v === true).length;
                const refundCount = [votes.client, votes.provider, arbiterVote].filter((v) => v === false).length;
                const settled = releaseCount >= 2 || refundCount >= 2;
                const tally = settled
                  ? (releaseCount >= 2 ? "Settled 2-of-3: release to the freelancer" : "Settled 2-of-3: refund the client")
                  : `${releaseCount + refundCount} of 3 votes in`;
                const reasoning = ai?.summary || m.deliveryCheck?.summary;
                const confidence = ai?.confidence ?? m.deliveryCheck?.confidence;
                const role = myRole === "freelancer" ? "provider" : myRole === "arbiter" ? "arbiter" : "client";
                const myVote = role === "provider" ? votes.provider : role === "arbiter" ? votes.arbiter : votes.client;
                const already = myVote != null;
                return (
                  <Card data-testid="dispute-panel">
                    <h2 className="text-xl">Dispute</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Two of client, freelancer and AI arbiter decide on-chain.{isDemoActive() ? " The connected wallet decides whose vote you cast." : ""}</p>
                    {m.disputeReason ? <p className="mt-3 text-sm" data-testid="dispute-reason"><span className="font-medium">Reason: </span>{m.disputeReason}</p> : null}
                    <p className="mt-3 text-sm font-medium" data-testid="vote-tally">{tally}</p>
                    <ul className="mt-2 grid gap-1 text-sm" data-testid="vote-list">
                      <li>Client: {voteText(votes.client)}</li>
                      <li>Freelancer: {voteText(votes.provider)}</li>
                      <li>AI arbiter: {voteText(arbiterVote)}</li>
                    </ul>
                    {aiVoted && (
                      <div className="mt-4 rounded-[var(--radius-input)] border p-3" data-testid="ai-arbiter-vote">
                        <p className="text-sm font-medium">AI arbiter voted to {arbiterVote ? "release to the freelancer" : "refund the client"}</p>
                        {confidence != null && <p className="mt-1 text-sm text-muted-foreground">Confidence {Math.round(Number(confidence) * 100)}%</p>}
                        {reasoning && <p className="mt-2 text-sm whitespace-pre-line">{reasoning}</p>}
                      </div>
                    )}
                    {m.live && st === "Disputed" && (
                      <button data-testid="ask-ai-arbiter" disabled={busy || aiVoted} onClick={() => run(() => api.requestAiArbiter(m.id), "AI arbiter vote submitted.", "ai-arbiter")} className="mt-3 min-h-11 rounded-full border px-5 text-sm hover:border-ink disabled:opacity-40">
                        {aiVoted ? "AI arbiter has voted" : acting === "ai-arbiter" ? "Asking the AI arbiter…" : "Ask the AI arbiter to vote"}
                      </button>
                    )}
                    {m.live && st === "Disputed" && already && (
                      <p className="mt-3 text-sm">Your vote is in: {voteText(myVote)}</p>
                    )}
                    {m.live && st === "Disputed" && !already && myRole === null && <p className="mt-3 text-sm text-muted-foreground">Only the client, the freelancer or the arbiter can vote.</p>}
                    {m.live && st === "Disputed" && !already && myRole !== null && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {myRole === "arbiter" ? (
                          <>
                            <button data-testid="arbiter-vote-release" disabled={busy} onClick={() => run(() => api.arbiterVote(m.id, true), "Arbiter vote recorded.")} className="min-h-11 rounded-full bg-ink px-5 text-sm text-on-dark disabled:opacity-40">Release to provider</button>
                            <button data-testid="arbiter-vote-refund" disabled={busy} onClick={() => run(() => api.arbiterVote(m.id, false), "Arbiter vote recorded.")} className="min-h-11 rounded-full border px-5 text-sm hover:border-danger disabled:opacity-40">Refund client</button>
                          </>
                        ) : myRole === "freelancer" ? (
                          <>
                            <button data-testid="provider-vote-release" disabled={busy} onClick={() => run(() => api.providerVote(m.id, true), "Freelancer vote recorded.")} className="min-h-11 rounded-full bg-ink px-5 text-sm text-on-dark disabled:opacity-40">Release to me</button>
                            <button data-testid="provider-vote-refund" disabled={busy} onClick={() => run(() => api.providerVote(m.id, false), "Freelancer vote recorded.")} className="min-h-11 rounded-full border px-5 text-sm hover:border-danger disabled:opacity-40">Refund the client</button>
                          </>
                        ) : (
                          <>
                            <button data-testid="client-vote-release" disabled={busy} onClick={() => run(() => api.clientVote(m.id, true), "Your vote is recorded.")} className="min-h-11 rounded-full bg-ink px-5 text-sm text-on-dark disabled:opacity-40">Release to provider</button>
                            <button data-testid="client-vote-refund" disabled={busy} onClick={() => run(() => api.clientVote(m.id, false), "Your vote is recorded.")} className="min-h-11 rounded-full border px-5 text-sm hover:border-danger disabled:opacity-40">Refund me</button>
                          </>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })()}
              {m.live && (st === "In review" || st === "Funded") && isFreelancer && (
                <div className="grid gap-2" data-testid="freelancer-actions">
                  <p className="text-sm text-muted-foreground">Waiting for the client to approve. If the client does not, you can open a dispute and two of three parties decide.</p>
                  <button data-testid="open-dispute-freelancer" disabled={busy} onClick={() => run(() => api.setMilestoneStatus(m.id, "Disputed", { reason: "Freelancer opened a dispute" }), "Dispute opened. Two of three parties decide.", "dispute")} className="min-h-11 rounded-full border text-sm hover:border-danger hover:text-danger">{acting === "dispute" ? "Opening dispute…" : "Open a dispute"}</button>
                </div>
              )}
              {m.live && (st === "In review" || st === "Funded") && !isClient && !isFreelancer && <p className="text-sm text-muted-foreground" data-testid="waiting-client">Only the client's wallet can approve this work.</p>}
              {m.live && (st === "In review" || st === "Funded") && isClient && (
                <div className="grid gap-2">
                  <PillButton data-testid="approve-work" variant="ink" size="lg" className="justify-between" disabled={busy} onClick={() => run(() => api.setMilestoneStatus(m.id, "Approved"), "Work approved on-chain by the client's wallet.")}>Approve work</PillButton>
                  <label htmlFor="dispute-reason" className="mt-2 text-sm text-muted-foreground">Reason for the dispute (optional)</label>
                  <textarea id="dispute-reason" name="disputeReason" aria-label="Reason for the dispute" value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)} placeholder="Why are you opening a dispute? (optional)" className="min-h-20 rounded-[var(--radius-input)] border bg-background p-3 text-sm" />
                  <button data-testid="open-dispute" disabled={busy} onClick={() => run(() => api.setMilestoneStatus(m.id, "Disputed", { reason: disputeReason }), "Dispute opened. Two of three parties decide.", "dispute")} className="min-h-11 rounded-full border text-sm hover:border-danger hover:text-danger">{acting === "dispute" ? "Opening dispute…" : "Open a dispute"}</button>
                  <p className="text-center text-xs text-muted-foreground">Signed by the client's wallet. Disputes are possible only before approval.</p>
                </div>
              )}
            </div>
          </div>
        );
      }}
    </Async>
  );
}
