export const MARKET_CATEGORIES = [
  "Web Dev",
  "Mobile",
  "Design",
  "Writing",
  "Video",
  "Smart Contracts",
  "Data/AI",
  "Marketing",
  "Other",
] as const;

export type MarketCategory = (typeof MARKET_CATEGORIES)[number];

export function isMarketCategory(value: string): value is MarketCategory {
  return (MARKET_CATEGORIES as readonly string[]).includes(value);
}

export interface Listing {
  id: string;
  category: MarketCategory;
  title: string;
  description: string;
  priceNgn: number;
  portfolioUrl: string;
  wallet: string;
  demo: boolean;
  createdAt: string;
}

export interface ThreadMessage {
  id: string;
  milestoneId: string;
  fromWallet: string;
  body: string;
  createdAt: string;
}

export interface StoredVerdict {
  milestoneId: string;
  hash: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface StoreAdapter {
  kind: "json" | "supabase";
  listListings(category?: MarketCategory | "All"): Promise<Listing[]>;
  getListing(id: string): Promise<Listing | null>;
  createListing(input: Omit<Listing, "id" | "createdAt"> & { id?: string; createdAt?: string }): Promise<Listing>;
  seedIfEmpty(seed: Listing[]): Promise<{ seeded: boolean; count: number }>;
  listMessages(milestoneId: string): Promise<ThreadMessage[]>;
  addMessage(input: { milestoneId: string; fromWallet: string; body: string }): Promise<ThreadMessage>;
  putVerdict(v: StoredVerdict): Promise<StoredVerdict>;
  getVerdict(milestoneId: string): Promise<StoredVerdict | null>;
  getVerdictByHash(hash: string): Promise<StoredVerdict | null>;
}
