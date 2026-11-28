import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/api";
import { useExternalWallet } from "@/components/app/ConnectWallet";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { shortAddress } from "@/wallet/external";
import { isPubkey } from "@escrow";
import type { Country } from "@/api/types";
import { SignChoice } from "@/components/app/SignChoice";
import { PageHead } from "@/components/app/AppShell";
import { Object3D } from "@/components/tethran/Object3D";
import { PillButton, usd } from "@/components/tethran/ui";
import { generateDemoKeys } from "@/solana/store";
import { isDemoActive } from "@/solana/demo";
import { samePubkey } from "@escrow";
import { cn } from "@/lib/utils";

type NewSearch = { provider?: string; title?: string; amountUsd?: string; criteria?: string };
export const Route = createFileRoute("/app/contracts/new")({
  validateSearch: (raw: Record<string, unknown>): NewSearch => {
    const out: NewSearch = {};
    if (typeof raw["provider"] === "string") out.provider = raw["provider"];
    if (typeof raw["title"] === "string") out.title = raw["title"];
    if (typeof raw["amountUsd"] === "string") out.amountUsd = raw["amountUsd"];
    if (typeof raw["criteria"] === "string") out.criteria = raw["criteria"];
    return out;
  },
  head: () => ({ meta: [{ title: "New contract — Tethran" }, { name: "description", content: "Set parties, milestones and create an escrow-ready contract on Solana." }] }),
  component: Builder,
});

const STEPS = ["Parties", "Milestones", "Review", "Sign"];
type M = { title: string; amount: string; criteria: string };
const input = "h-12 w-full rounded-[var(--radius-input)] border bg-surface px-4 focus:border-ink focus:outline-none";

function Builder() {
  const nav = useNavigate();
  const search = Route.useSearch();
  const modal = useWalletModal();
  const extW = useExternalWallet();
  const [step, setStep] = useState(0);
  const [client, setClient] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [country, setCountry] = useState("NG");
  const [providerName, setProviderName] = useState("");
  const [providerAddr, setProviderAddr] = useState(search.provider ?? "");
  const [arbiterAddr, setArbiterAddr] = useState("");
  const [ms, setMs] = useState<M[]>([{ title: search.title ?? "", amount: search.amountUsd ?? "", criteria: search.criteria ?? "" }]);
  const [signed, setSigned] = useState(false);
  const total = ms.reduce((a, m) => a + (Number(m.amount) || 0), 0);
  const providerIsClient = Boolean(extW.address && isPubkey(providerAddr) && samePubkey(extW.address, providerAddr));
  const arbiterIsParty = Boolean(isPubkey(arbiterAddr) && ((extW.address && samePubkey(extW.address, arbiterAddr)) || (isPubkey(providerAddr) && samePubkey(providerAddr, arbiterAddr))));
  const emailOk = !email.trim() || /\S+@\S+/.test(email);
  const partiesOk = client.trim() && emailOk && isPubkey(providerAddr) && isPubkey(arbiterAddr) && !providerIsClient && !arbiterIsParty && extW.connected;
  // The arbiter is a neutral third wallet. Default to the Tethran AI arbiter so a first contract needs no extra setup.
  useEffect(() => {
    if (arbiterAddr) return;
    let live = true;
    api.fetchAiArbiter().then((a) => { if (live && a.configured && a.publicKey) setArbiterAddr((cur) => cur || a.publicKey!); }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const valid = [partiesOk, ms.length > 0 && ms.every((m) => m.title.trim() && Number(m.amount) > 0), true, signed && extW.connected][step];

  const fillDemo = () => {
    const keys = generateDemoKeys();
    setProviderAddr(keys.provider);
    setArbiterAddr(keys.arbiter);
    toast.success("Demo freelancer and arbiter addresses filled.");
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHead eyebrow={`Step ${step + 1} of 4`} light="New" title="contract" />
      <ol className="mb-8 flex gap-2" aria-label="Progress">
        {STEPS.map((s, k) => <li key={s} className="flex-1"><span className={cn("block h-1.5 rounded-full", k <= step ? "bg-ink" : "bg-line")} /><span className={cn("mt-2 block text-xs", k === step ? "font-medium" : "text-muted-foreground")}>{s}</span></li>)}
      </ol>
      <div className="rounded-[var(--radius-sheet)] border bg-surface p-6 shadow-soft md:p-8">
        {step === 0 && (
          <div className="grid gap-4">
            <label className="grid gap-1.5 text-sm font-medium">Client name<input className={input} value={client} onChange={(e) => setClient(e.target.value)} placeholder="Your name or company" /></label>
            <label className="grid gap-1.5 text-sm font-medium">Client email (optional)<input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
            <div className="grid gap-1.5 text-sm">
              <p className="font-medium">Client wallet</p>
              {extW.connected && extW.address
                ? <p className="font-mono text-sm">{shortAddress(extW.address)} <span className="font-sans text-xs font-normal text-muted-foreground">— this connected wallet funds and approves.</span></p>
                : <button type="button" onClick={() => modal.setVisible(true)} className="inline-flex min-h-11 w-fit items-center rounded-full border px-4 text-sm hover:border-ink">Connect Phantom or Solflare</button>}
            </div>
            <label className="grid gap-1.5 text-sm font-medium">Freelancer name<input className={input} value={providerName} onChange={(e) => setProviderName(e.target.value)} placeholder="Who is doing the work" /></label>
            <label className="grid gap-1.5 text-sm font-medium">Freelancer Solana address
              <input className={input + " font-mono"} value={providerAddr} onChange={(e) => setProviderAddr(e.target.value.trim())} placeholder="Base58 public key" aria-invalid={!!providerAddr && !isPubkey(providerAddr)} />
              {providerAddr && !isPubkey(providerAddr) && <span className="text-xs font-normal text-danger">Not a valid Solana address (addresses are case-sensitive).</span>}
              {providerIsClient && <span className="text-xs font-normal text-danger">The freelancer needs a different wallet from yours. Ask them for theirs (Phantom, Solflare, or a Pollar wallet).</span>}
              {!providerAddr && <span className="text-xs font-normal text-muted-foreground">The freelancer's own wallet address: they get paid here. No Phantom? They can sign in with Pollar on the Wallet page and copy the address.</span>}
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Arbiter Solana address
              <input className={input + " font-mono"} value={arbiterAddr} onChange={(e) => setArbiterAddr(e.target.value.trim())} placeholder="Base58 public key" aria-invalid={!!arbiterAddr && !isPubkey(arbiterAddr)} />
              {arbiterAddr && !isPubkey(arbiterAddr) && <span className="text-xs font-normal text-danger">Not a valid Solana address (addresses are case-sensitive).</span>}
              {arbiterIsParty && <span className="text-xs font-normal text-danger">The arbiter must be a neutral third wallet, not the client or the freelancer.</span>}
              <span className="text-xs font-normal text-muted-foreground">The arbiter only votes if there is a dispute (two of three decide). Filled with the Tethran AI arbiter by default; paste a person's address to use a human instead.</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {isDemoActive() && <button type="button" onClick={fillDemo} className="inline-flex min-h-11 w-fit items-center rounded-full border px-4 text-sm hover:border-ink">Fill demo freelancer & arbiter</button>}
              <button type="button" onClick={async () => {
                try {
                  const a = await api.fetchAiArbiter();
                  if (!a.configured || !a.publicKey) { toast.error("AI arbiter is not configured (set AI_ARBITER_KEYPAIR)."); return; }
                  setArbiterAddr(a.publicKey);
                  toast.success("AI arbiter address filled. A human can still be set instead; the AI only auto-votes if it is the arbiter and confidence is high enough.");
                } catch (e) { toast.error((e as Error).message); }
              }} className="inline-flex min-h-11 w-fit items-center rounded-full border px-4 text-sm hover:border-ink">Use Tethran AI arbiter</button>
            </div>
            <label className="grid gap-1.5 text-sm font-medium">Your country profile
              <select className={input} value={country} onChange={(e) => setCountry(e.target.value)}><option value="NG">Nigeria</option><option value="KE">Kenya</option><option value="ZA">South Africa</option><option value="GH">Ghana</option></select>
              <span className="text-xs font-normal text-muted-foreground">Tethran is a payout rail for Nigerian freelancers: USDC in, work approved or disputed on-chain, naira out later. There is no live naira off-ramp yet.</span>
            </label>
          </div>
        )}
        {step === 1 && (
          <div className="grid gap-4">
            {ms.map((m, k) => (
              <fieldset key={k} className="grid gap-3 rounded-[var(--radius-card)] border p-4">
                <legend className="px-1 font-mono text-xs text-muted-foreground">Milestone {k + 1}</legend>
                <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                  <input aria-label="Title" className={input} placeholder="e.g. Logo design" value={m.title} onChange={(e) => setMs(ms.map((x, j) => j === k ? { ...x, title: e.target.value } : x))} />
                  <input aria-label="Amount in dollars" className={input + " font-mono"} inputMode="decimal" placeholder="Any amount, e.g. 250" value={m.amount} onChange={(e) => setMs(ms.map((x, j) => j === k ? { ...x, amount: e.target.value.replace(/[^\d.]/g, "") } : x))} />
                </div>
                <input aria-label="Acceptance criteria" className={input} placeholder="Done when… (separate criteria with ;)" value={m.criteria} onChange={(e) => setMs(ms.map((x, j) => j === k ? { ...x, criteria: e.target.value } : x))} />
                {ms.length > 1 && <button onClick={() => setMs(ms.filter((_, j) => j !== k))} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm text-muted-foreground hover:text-danger"><Trash2 className="size-4" aria-hidden />Remove</button>}
              </fieldset>
            ))}
            <button onClick={() => setMs([...ms, { title: "", amount: "", criteria: "" }])} className="flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed text-sm hover:border-ink"><Plus className="size-4" aria-hidden />Add milestone</button>
          </div>
        )}
        {step === 2 && (
          <div>
            <p className="text-sm text-muted-foreground">With {client} · {country} · test USDC on Solana</p>
            <ul className="mt-4 divide-y">{ms.map((m, k) => <li key={k} className="flex justify-between py-3"><span>{m.title}<span className="block text-sm text-muted-foreground">{m.criteria}</span></span><span className="font-mono">{usd(Number(m.amount))}</span></li>)}</ul>
            <div className="mt-4 flex items-baseline justify-between border-t pt-4"><span className="font-medium">Total</span><span className="font-display text-4xl font-semibold tracking-[-0.04em]">{usd(total)}</span></div>
            <p className="mt-1 text-right text-sm text-muted-foreground">Platform fee 5%: {usd(Math.round(total * 5) / 100)}, deducted from the freelancer's payout on release · the client pays exactly the total</p>
          </div>
        )}
        {step === 3 && (
          <div className="text-center">
            <Object3D name="contract" className="mx-auto size-40" decorative />
            <p className="mt-2 text-lg">Create this contract for {client}.</p>
            <p className="mt-2 text-sm text-muted-foreground">The connected wallet is the client. Escrow is funded later, when the client pays the invoice in test USDC.</p>
            <label className="mx-auto mt-6 flex w-fit min-h-11 cursor-pointer items-center gap-3 rounded-full border px-5">
              <input type="checkbox" checked={signed} onChange={(e) => setSigned(e.target.checked)} className="size-5 accent-[var(--ink)]" />I agree to these milestones
            </label>
          </div>
        )}
      </div>
      <div className="mt-6 flex justify-between">
        <button disabled={step === 0} onClick={() => setStep(step - 1)} className="min-h-11 rounded-full px-5 text-sm disabled:opacity-40">Back</button>
        {step < 3 ? <PillButton disabled={!valid} onClick={() => setStep(step + 1)}>Continue</PillButton>
          : <SignChoice label={busy ? "Creating…" : "Create contract"} busy={!valid || busy} onSign={async () => {
            setBusy(true);
            try {
              const r = await api.createContract({
                clientName: client,
                clientEmail: email,
                country: country as Country,
                milestones: ms.map((m) => ({ title: m.title, amountUsd: Number(m.amount), criteria: m.criteria })),
                providerAddress: providerAddr,
                arbiterAddress: arbiterAddr,
                providerName,
              }, "wallet");
              toast.success("Contract created", { description: "The invoice is ready to share. The client funds escrow from their Solana wallet.", icon: <Check className="size-4" /> });
              if (r.invoiceId) nav({ to: "/app/invoice/$id", params: { id: r.invoiceId } }); else nav({ to: "/app/dashboard" });
            } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
          }} />}
      </div>
    </div>
  );
}
