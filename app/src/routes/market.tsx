import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/api";
import { TryDemoButton } from "@/components/app/TryDemoButton";
import { useExternalWallet } from "@/components/app/ConnectWallet";
import { Logo, PillButton, PillLink, usd } from "@/components/tethran/ui";
import { MARKET_CATEGORIES, isMarketCategory, type MarketCategory } from "@market";
import { shortAddress } from "@/wallet/external";

export const Route = createFileRoute("/market")({
  head: () => ({
    meta: [
      { title: "Marketplace — Tethran" },
      { name: "description", content: "Browse freelancer skill listings. Hire opens a prefilled milestone contract. Demo listings are clearly marked." },
      { property: "og:title", content: "Tethran marketplace" },
      { property: "og:description", content: "Skill listings with starting prices in naira and reputation from on-chain receipts." },
    ],
  }),
  component: MarketPage,
});

type Listing = {
  id: string;
  category: MarketCategory;
  title: string;
  description: string;
  priceNgn: number;
  portfolioUrl: string;
  wallet: string;
  demo: boolean;
};

export function MarketPage() {
  const nav = useNavigate();
  const w = useExternalWallet();
  const [category, setCategory] = useState<"All" | MarketCategory>("All");
  const [listings, setListings] = useState<Listing[]>([]);
  const [rate, setRate] = useState(1500);
  const [post, setPost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ category: "Web Dev", title: "", description: "", priceNgn: "150000", portfolioUrl: "" });

  const load = async (cat: "All" | MarketCategory) => {
    const r = await api.listListings(cat);
    setListings((r.listings ?? []) as Listing[]);
  };

  useEffect(() => { void load(category); }, [category]);
  useEffect(() => {
    api.quoteCashOut(1).then((q) => { if (q.rate > 0) setRate(q.rate); }).catch(() => undefined);
  }, []);

  const usdc = (ngn: number) => ngn / (rate || 1500);

  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/"><Logo /></Link>
          <div className="flex flex-wrap gap-2">
            <TryDemoButton />
            <PillLink to="/app/contracts/new" variant="ink">Start a contract</PillLink>
          </div>
        </div>
        <h1 className="mt-10 text-4xl md:text-5xl"><span className="weight-light">Skill</span> marketplace.</h1>
        <p className="mt-3 max-w-xl text-muted-foreground">Starting prices in naira, with an indicative USDC equivalent. Hire pre-fills a milestone contract. Listings marked Demo are seed data.</p>
        <div className="mt-6 flex flex-wrap gap-2">
          {(["All", ...MARKET_CATEGORIES] as const).map((c) => (
            <button key={c} onClick={() => setCategory(c)} className={`rounded-full border px-4 py-2 text-sm ${category === c ? "bg-ink text-on-dark" : "hover:border-ink"}`}>{c}</button>
          ))}
        </div>
        <ul className="mt-8 grid gap-4 md:grid-cols-2">
          {listings.map((l) => (
            <li key={l.id} className="rounded-[var(--radius-card)] border bg-surface p-5 shadow-soft">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{l.category}</p>
                {l.demo && <span className="rounded-full border border-dashed px-2 py-0.5 font-mono text-[0.68rem] uppercase">Demo data</span>}
              </div>
              <h2 className="mt-2 text-xl">{l.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{l.description}</p>
              <p className="mt-4 font-display text-3xl font-semibold tracking-[-0.04em]">₦{l.priceNgn.toLocaleString("en-NG")}</p>
              <p className="text-sm text-muted-foreground">≈ {usd(Number(usdc(l.priceNgn).toFixed(2)))} at an indicative ₦{rate.toLocaleString()}/USDC</p>
              <p className="mt-2 font-mono text-xs">Wallet {shortAddress(l.wallet)} · <Link to="/u/$wallet" params={{ wallet: l.wallet }} className="underline">Reputation</Link>
                {l.portfolioUrl && <> · <a href={l.portfolioUrl} target="_blank" rel="noopener noreferrer" className="underline">Portfolio</a></>}</p>
              <div className="mt-4">
                <PillButton onClick={() => nav({
                  to: "/app/contracts/new",
                  search: { provider: l.wallet, title: l.title, amountUsd: String(Math.max(1, Math.round(usdc(l.priceNgn)))), criteria: `Deliver the work described in: ${l.title}` },
                })} data-testid="hire-listing">Hire</PillButton>
              </div>
            </li>
          ))}
        </ul>
        {listings.length === 0 && <p className="mt-8 text-muted-foreground">No listings in this category yet.</p>}
        <div className="mt-12 rounded-[var(--radius-sheet)] border bg-surface p-6">
          <button onClick={() => setPost(!post)} className="text-lg font-medium">Post a skill</button>
          {post && (
            <form className="mt-4 grid gap-3" onSubmit={async (e) => {
              e.preventDefault();
              if (!w.address) { toast.error("Connect a wallet or Try demo first."); return; }
              if (!isMarketCategory(form.category)) return;
              setBusy(true);
              try {
                await api.createListing({ ...form, category: form.category, priceNgn: Number(form.priceNgn), wallet: w.address });
                toast.success("Listing published");
                setPost(false);
                await load(category);
              } catch (err) { toast.error((err as Error).message); }
              finally { setBusy(false); }
            }}>
              <select className="h-12 rounded-[var(--radius-input)] border bg-background px-4" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {MARKET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              <input className="h-12 rounded-[var(--radius-input)] border bg-background px-4" placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <textarea className="min-h-28 rounded-[var(--radius-input)] border bg-background p-3" placeholder="What you offer" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              <input className="h-12 rounded-[var(--radius-input)] border bg-background px-4 font-mono" inputMode="numeric" placeholder="Starting price (NGN)" value={form.priceNgn} onChange={(e) => setForm({ ...form, priceNgn: e.target.value.replace(/[^\d]/g, "") })} />
              <input className="h-12 rounded-[var(--radius-input)] border bg-background px-4" placeholder="Portfolio URL (optional)" value={form.portfolioUrl} onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })} />
              <p className="text-xs text-muted-foreground">Posted as {w.address ? shortAddress(w.address) : "your connected or demo wallet"}.</p>
              <PillButton disabled={busy}>{busy ? "Publishing…" : "Publish listing"}</PillButton>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
