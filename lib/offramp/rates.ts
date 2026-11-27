import type { CashOutQuote, RateQuote } from "./types";

const TEXTILE = "https://api.textilecredit.com/tickers?ticker_id=USDC_NGN";
const FRANKFURTER = "https://api.frankfurter.dev/v2/rates?base=USD&quotes=NGN";

function fixedRateFromEnv(env: Record<string, string | undefined> = process.env): number | null {
  const raw = (env["VITE_USDC_NGN_RATE"] ?? env["USDC_NGN_RATE"] ?? "").trim();
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function getJson(url: string, ms = 6000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export async function fetchRate(env: Record<string, string | undefined> = process.env): Promise<RateQuote> {
  try {
    const raw = await getJson(TEXTILE);
    const row = Array.isArray(raw) ? raw[0] : raw;
    const rec = row as { last_price?: string; bid?: string; ask?: string } | undefined;
    const n = Number(rec?.last_price || rec?.bid || rec?.ask);
    if (Number.isFinite(n) && n > 0) {
      return {
        rate: n,
        source: "textile",
        sourceLabel: "Textile public USDC/NGN feed (indicative, not a payout quote)",
        asOf: new Date().toISOString(),
        fallback: false,
      };
    }
  } catch {
    // try next
  }
  try {
    const raw = await getJson(FRANKFURTER);
    const row = Array.isArray(raw) ? raw[0] : raw;
    const rec = row as { rate?: number; date?: string };
    const n = Number(rec?.rate);
    if (Number.isFinite(n) && n > 0) {
      return {
        rate: n,
        source: "frankfurter",
        sourceLabel: "Frankfurter USD/NGN reference (used as a USDC proxy; not a payout quote)",
        asOf: rec.date ? `${rec.date}T00:00:00.000Z` : new Date().toISOString(),
        fallback: false,
      };
    }
  } catch {
    // try next
  }
  const fixed = fixedRateFromEnv(env) ?? 1500;
  return {
    rate: fixed,
    source: "fixed",
    sourceLabel: `Configured fixed rate (${fixed} NGN per USDC). Not a live market quote.`,
    asOf: new Date().toISOString(),
    fallback: true,
  };
}

export function quoteFromRate(usdc: number, rate: RateQuote): CashOutQuote {
  const amount = Math.max(0, usdc);
  const ngn = Math.round(amount * rate.rate * 100) / 100;
  return { ...rate, usdc: amount, ngn };
}

export async function quoteUsdcToNgn(usdc: number, env?: Record<string, string | undefined>): Promise<CashOutQuote> {
  return quoteFromRate(usdc, await fetchRate(env));
}
