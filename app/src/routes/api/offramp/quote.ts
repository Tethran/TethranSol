import { createFileRoute } from "@tanstack/react-router";
import { quoteUsdcToNgn } from "@offramp";

export const Route = createFileRoute("/api/offramp/quote")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const usdc = Number(new URL(request.url).searchParams.get("usdc") ?? "0");
        const q = await quoteUsdcToNgn(Number.isFinite(usdc) && usdc >= 0 ? usdc : 0);
        return Response.json(q);
      },
    },
  },
});
