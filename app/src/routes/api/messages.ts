import { createFileRoute } from "@tanstack/react-router";
import { isPubkey } from "@escrow";
import { jsonError, jsonOk, readJson, readyStore } from "@store";

export const Route = createFileRoute("/api/messages")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const milestoneId = (new URL(request.url).searchParams.get("milestone") ?? "").trim();
        if (!milestoneId) return jsonError("Pass milestone");
        const store = await readyStore();
        return jsonOk({ messages: await store.listMessages(milestoneId) });
      },
      POST: async ({ request }) => {
        try {
          const body = await readJson<{ milestoneId?: string; fromWallet?: string; body?: string }>(request);
          const milestoneId = String(body.milestoneId ?? "").trim();
          const fromWallet = String(body.fromWallet ?? "").trim();
          const text = String(body.body ?? "").trim();
          if (!milestoneId) return jsonError("milestoneId is required");
          if (!isPubkey(fromWallet)) return jsonError("fromWallet must be a valid Solana address");
          if (text.length < 1 || text.length > 2000) return jsonError("Message must be 1–2000 characters");
          const store = await readyStore();
          const message = await store.addMessage({ milestoneId, fromWallet, body: text });
          return jsonOk(message, 201);
        } catch (e) {
          return jsonError((e as Error).message, 500);
        }
      },
    },
  },
});
