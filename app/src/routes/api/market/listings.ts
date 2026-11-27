import { createFileRoute } from "@tanstack/react-router";
import { isPubkey } from "@escrow";
import { isMarketCategory, jsonError, jsonOk, readJson, readyStore, type MarketCategory } from "@store";

export const Route = createFileRoute("/api/market/listings")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const category = (new URL(request.url).searchParams.get("category") ?? "All").trim();
          const store = await readyStore();
          const filter = category && category !== "All" && isMarketCategory(category) ? (category as MarketCategory) : "All";
          const listings = await store.listListings(filter);
          return jsonOk({ store: store.kind, listings });
        } catch (e) {
          return jsonError((e as Error).message, 500);
        }
      },
      POST: async ({ request }) => {
        try {
          const body = await readJson<{
            category?: string;
            title?: string;
            description?: string;
            priceNgn?: number;
            portfolioUrl?: string;
            wallet?: string;
          }>(request);
          if (!body.category || !isMarketCategory(body.category)) return jsonError("Pick a category from the list");
          const title = String(body.title ?? "").trim();
          const description = String(body.description ?? "").trim();
          const portfolioUrl = String(body.portfolioUrl ?? "").trim();
          const wallet = String(body.wallet ?? "").trim();
          const priceNgn = Number(body.priceNgn);
          if (title.length < 3 || title.length > 120) return jsonError("Title must be 3–120 characters");
          if (description.length < 10 || description.length > 2000) return jsonError("Description must be 10–2000 characters");
          if (!Number.isFinite(priceNgn) || priceNgn < 1000) return jsonError("Starting price must be at least ₦1,000");
          if (portfolioUrl && !/^https?:\/\//i.test(portfolioUrl)) return jsonError("Portfolio link must be an http(s) URL");
          if (!isPubkey(wallet)) return jsonError("Wallet must be a valid Solana address");
          const store = await readyStore();
          const listing = await store.createListing({
            category: body.category,
            title,
            description,
            priceNgn: Math.round(priceNgn),
            portfolioUrl,
            wallet,
            demo: false,
          });
          return jsonOk(listing, 201);
        } catch (e) {
          return jsonError((e as Error).message, 500);
        }
      },
    },
  },
});
