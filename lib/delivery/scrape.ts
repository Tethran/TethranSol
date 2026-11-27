import type { FetchedSource } from "./types";

const MAX = 12_000;
const UA = "tethran-solana-demo (Dev3pack 2026)";

function clip(s: string): string {
  const t = s.replace(/\s+\n/g, "\n").trim();
  return t.length > MAX ? `${t.slice(0, MAX)}\n…[truncated]` : t;
}

/** Cheap HTML-to-text: drop scripts/styles, prefer article/main, keep title. */
export function htmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = decode(titleMatch?.[1]?.trim() ?? "");
  let body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
  const article = body.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]
    ?? body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]
    ?? body;
  const text = decode(
    article
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h1|h2|h3|li|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/[ \t]{2,}/g, " "),
  );
  return { title, text: clip(text) };
}

function decode(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

async function firecrawl(url: string): Promise<FetchedSource | null> {
  const key = (process.env["FIRECRAWL_API_KEY"] ?? "").trim();
  if (!key) return null;
  const res = await fetch("https://api.firecrawl.dev/v1/scrape", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ url, formats: ["markdown", "html"] }),
  });
  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    data?: { markdown?: string; html?: string; metadata?: { title?: string } };
    error?: string;
  } | null;
  if (!res.ok || !json?.success) {
    return { kind: "live", url, title: "", text: "", error: `Firecrawl failed (${res.status}): ${json?.error ?? "unknown"}` };
  }
  const md = json.data?.markdown ?? "";
  const html = json.data?.html ?? "";
  const extracted = md.trim() ? { title: json.data?.metadata?.title ?? "", text: clip(md) } : htmlToText(html);
  return { kind: "live", url, title: extracted.title || json.data?.metadata?.title || url, text: extracted.text };
}

export async function fetchLive(raw: string): Promise<FetchedSource> {
  const url = raw.trim();
  if (!url) return { kind: "live", url, title: "", text: "", error: "No live URL" };
  try {
    const fc = await firecrawl(url);
    if (fc) {
      if (fc.error) {
        // Fall through to plain fetch when Firecrawl errors.
      } else {
        return fc;
      }
    }
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" }, redirect: "follow" });
    const html = await res.text();
    if (!res.ok) return { kind: "live", url, title: "", text: "", error: `Live URL fetch failed (${res.status})` };
    const extracted = htmlToText(html);
    return { kind: "live", url, title: extracted.title || url, text: extracted.text };
  } catch (e) {
    return { kind: "live", url, title: "", text: "", error: (e as Error).message };
  }
}
