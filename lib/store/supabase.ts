import { randomUUID } from "node:crypto";
import type { Listing, StoreAdapter, StoredVerdict, ThreadMessage } from "./types";

function creds(): { url: string; key: string } {
  const url = (process.env["SUPABASE_URL"] ?? "").replace(/\/$/, "");
  const key = process.env["SUPABASE_KEY"] ?? process.env["SUPABASE_ANON_KEY"] ?? "";
  if (!url || !key) throw new Error("Supabase is not configured");
  return { url, key };
}

async function rest<T>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
  const { url, key } = creds();
  const init: RequestInit = {
    method,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      prefer: "return=representation",
      ...extra,
    },
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(`${url}/rest/v1/${path}`, init);
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Supabase ${method} ${path} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  if (!text) return [] as T;
  return JSON.parse(text) as T;
}

function asListing(row: Record<string, unknown>): Listing {
  return {
    id: String(row["id"]),
    category: row["category"] as Listing["category"],
    title: String(row["title"]),
    description: String(row["description"]),
    priceNgn: Number(row["price_ngn"]),
    portfolioUrl: String(row["portfolio_url"] ?? ""),
    wallet: String(row["wallet"]),
    demo: Boolean(row["demo"]),
    createdAt: String(row["created_at"]),
  };
}

function asMessage(row: Record<string, unknown>): ThreadMessage {
  return {
    id: String(row["id"]),
    milestoneId: String(row["milestone_id"]),
    fromWallet: String(row["from_wallet"]),
    body: String(row["body"]),
    createdAt: String(row["created_at"]),
  };
}

function asVerdict(row: Record<string, unknown>): StoredVerdict {
  const payload = row["payload"];
  return {
    milestoneId: String(row["milestone_id"]),
    hash: String(row["hash"]),
    payload: payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {},
    createdAt: String(row["created_at"]),
  };
}

export function supabaseConfigured(): boolean {
  return Boolean((process.env["SUPABASE_URL"] ?? "").trim() && (process.env["SUPABASE_KEY"] ?? process.env["SUPABASE_ANON_KEY"] ?? "").trim());
}

export function supabaseStore(): StoreAdapter {
  return {
    kind: "supabase",
    async listListings(category) {
      const q =
        !category || category === "All"
          ? "listings?select=*&order=created_at.desc"
          : `listings?select=*&category=eq.${encodeURIComponent(category)}&order=created_at.desc`;
      const rows = await rest<Record<string, unknown>[]>("GET", q);
      return rows.map(asListing);
    },
    async getListing(id) {
      const rows = await rest<Record<string, unknown>[]>("GET", `listings?id=eq.${encodeURIComponent(id)}&select=*`);
      return rows[0] ? asListing(rows[0]) : null;
    },
    async createListing(input) {
      const row = {
        id: input.id ?? `lst-${randomUUID()}`,
        category: input.category,
        title: input.title,
        description: input.description,
        price_ngn: input.priceNgn,
        portfolio_url: input.portfolioUrl,
        wallet: input.wallet,
        demo: input.demo,
        created_at: input.createdAt ?? new Date().toISOString(),
      };
      const rows = await rest<Record<string, unknown>[]>("POST", "listings", row);
      const first = rows[0];
      if (!first) throw new Error("Supabase did not return the created listing");
      return asListing(first);
    },
    async seedIfEmpty(seed) {
      const existing = await rest<Record<string, unknown>[]>("GET", "listings?select=id");
      if (existing.length > 0) return { seeded: false, count: existing.length };
      for (const l of seed) {
        await rest("POST", "listings", {
          id: l.id,
          category: l.category,
          title: l.title,
          description: l.description,
          price_ngn: l.priceNgn,
          portfolio_url: l.portfolioUrl,
          wallet: l.wallet,
          demo: l.demo,
          created_at: l.createdAt,
        });
      }
      return { seeded: true, count: seed.length };
    },
    async listMessages(milestoneId) {
      const rows = await rest<Record<string, unknown>[]>(
        "GET",
        `messages?milestone_id=eq.${encodeURIComponent(milestoneId)}&select=*&order=created_at.asc`,
      );
      return rows.map(asMessage);
    },
    async addMessage(input) {
      const rows = await rest<Record<string, unknown>[]>("POST", "messages", {
        id: `msg-${randomUUID()}`,
        milestone_id: input.milestoneId,
        from_wallet: input.fromWallet,
        body: input.body,
        created_at: new Date().toISOString(),
      });
      const first = rows[0];
      if (!first) throw new Error("Supabase did not return the message");
      return asMessage(first);
    },
    async putVerdict(v) {
      const rows = await rest<Record<string, unknown>[]>(
        "POST",
        "verdicts",
        { milestone_id: v.milestoneId, hash: v.hash, payload: v.payload, created_at: v.createdAt },
        { prefer: "return=representation,resolution=merge-duplicates" },
      );
      const first = rows[0];
      return first ? asVerdict(first) : v;
    },
    async getVerdict(milestoneId) {
      const rows = await rest<Record<string, unknown>[]>(
        "GET",
        `verdicts?milestone_id=eq.${encodeURIComponent(milestoneId)}&select=*`,
      );
      return rows[0] ? asVerdict(rows[0]) : null;
    },
    async getVerdictByHash(hash) {
      const rows = await rest<Record<string, unknown>[]>(
        "GET",
        `verdicts?hash=eq.${encodeURIComponent(hash.trim().toLowerCase())}&select=*`,
      );
      return rows[0] ? asVerdict(rows[0]) : null;
    },
  };
}
