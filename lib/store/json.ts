import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { storeFile, dataDir } from "./paths";
import type { Listing, MarketCategory, StoreAdapter, StoredVerdict, ThreadMessage } from "./types";

interface FileShape {
  listings: Listing[];
  messages: ThreadMessage[];
  verdicts: StoredVerdict[];
}

function empty(): FileShape {
  return { listings: [], messages: [], verdicts: [] };
}

function read(): FileShape {
  const file = storeFile();
  try {
    if (!fs.existsSync(file)) return empty();
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<FileShape>;
    return {
      listings: Array.isArray(raw.listings) ? raw.listings : [],
      messages: Array.isArray(raw.messages) ? raw.messages : [],
      verdicts: Array.isArray(raw.verdicts) ? raw.verdicts : [],
    };
  } catch {
    return empty();
  }
}

function write(data: FileShape): void {
  const dir = dataDir();
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.store.${process.pid}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, storeFile());
}

export function jsonStore(): StoreAdapter {
  return {
    kind: "json",
    async listListings(category) {
      const all = read().listings;
      if (!category || category === "All") return all.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return all.filter((l) => l.category === category).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async getListing(id) {
      return read().listings.find((l) => l.id === id) ?? null;
    },
    async createListing(input) {
      const data = read();
      const listing: Listing = {
        id: input.id ?? `lst-${randomUUID()}`,
        category: input.category,
        title: input.title,
        description: input.description,
        priceNgn: input.priceNgn,
        portfolioUrl: input.portfolioUrl,
        wallet: input.wallet,
        demo: input.demo,
        createdAt: input.createdAt ?? new Date().toISOString(),
      };
      data.listings.unshift(listing);
      write(data);
      return listing;
    },
    async seedIfEmpty(seed) {
      const data = read();
      if (data.listings.length > 0) return { seeded: false, count: data.listings.length };
      data.listings = seed.slice();
      write(data);
      return { seeded: true, count: data.listings.length };
    },
    async listMessages(milestoneId) {
      return read()
        .messages.filter((m) => m.milestoneId === milestoneId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async addMessage(input) {
      const data = read();
      const msg: ThreadMessage = {
        id: `msg-${randomUUID()}`,
        milestoneId: input.milestoneId,
        fromWallet: input.fromWallet,
        body: input.body,
        createdAt: new Date().toISOString(),
      };
      data.messages.push(msg);
      write(data);
      return msg;
    },
    async putVerdict(v) {
      const data = read();
      const i = data.verdicts.findIndex((x) => x.milestoneId === v.milestoneId);
      if (i >= 0) data.verdicts[i] = v;
      else data.verdicts.push(v);
      write(data);
      return v;
    },
    async getVerdict(milestoneId) {
      return read().verdicts.find((v) => v.milestoneId === milestoneId) ?? null;
    },
    async getVerdictByHash(hash) {
      const h = hash.trim().toLowerCase();
      return read().verdicts.find((v) => v.hash.toLowerCase() === h) ?? null;
    },
  };
}
