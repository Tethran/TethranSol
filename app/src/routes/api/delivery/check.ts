import { createFileRoute } from "@tanstack/react-router";
import { runDeliveryCheck, type DeliveryInput } from "@delivery";
import { jsonError, jsonOk, readJson, readyStore } from "@store";

export const Route = createFileRoute("/api/delivery/check")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await readJson<Partial<DeliveryInput>>(request);
          const milestoneId = String(body.milestoneId ?? "").trim();
          if (!milestoneId) return jsonError("milestoneId is required");
          const verdict = await runDeliveryCheck({
            milestoneId,
            title: String(body.title ?? ""),
            criteria: String(body.criteria ?? ""),
            githubUrl: String(body.githubUrl ?? ""),
            liveUrl: String(body.liveUrl ?? ""),
            notes: String(body.notes ?? ""),
          });
          const store = await readyStore();
          await store.putVerdict({
            milestoneId,
            hash: verdict.hash,
            payload: verdict as unknown as Record<string, unknown>,
            createdAt: verdict.at,
          });
          return jsonOk(verdict);
        } catch (e) {
          return jsonError((e as Error).message, 500);
        }
      },
    },
  },
});
