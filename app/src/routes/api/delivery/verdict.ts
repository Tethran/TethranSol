import { createFileRoute } from "@tanstack/react-router";
import { jsonError, jsonOk, readyStore } from "@store";

export const Route = createFileRoute("/api/delivery/verdict")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const milestone = (url.searchParams.get("milestone") ?? "").trim();
        const hash = (url.searchParams.get("hash") ?? "").trim();
        if (!milestone && !hash) return jsonError("Pass milestone or hash");
        const store = await readyStore();
        const row = milestone ? await store.getVerdict(milestone) : await store.getVerdictByHash(hash);
        if (!row) return jsonError("No verdict stored for that id", 404);
        return jsonOk(row);
      },
    },
  },
});
