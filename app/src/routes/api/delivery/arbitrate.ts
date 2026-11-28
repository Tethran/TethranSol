import { createFileRoute } from "@tanstack/react-router";
import {
  aiArbiterPublicKey,
  hexToBytes,
  loadAiArbiter,
  minConfidence,
  shouldAutoCast,
  type DeliveryVerdict,
} from "@delivery";
import {
  castDecision,
  clientFromEnv,
  fetchMilestone,
  isMilestoneHex,
  nodeWallet,
} from "@escrow";
import { jsonError, jsonOk, loadRootEnv, readJson, readyStore } from "@store";
import { friendlyOnchainMessage, isAlreadyVoted } from "@/lib/onchain-error";

export const Route = createFileRoute("/api/delivery/arbitrate")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          loadRootEnv();
          const body = await readJson<{ milestoneId?: string; reason?: string }>(request);
          const milestoneId = String(body.milestoneId ?? "").trim();
          if (!isMilestoneHex(milestoneId)) return jsonError("milestoneId must be the 32-byte hex id");
          const reason = String(body.reason ?? "").trim();
          const kp = loadAiArbiter();
          if (!kp) return jsonError("AI arbiter is not configured (set AI_ARBITER_SECRET or AI_ARBITER_KEYPAIR)", 503);

          const store = await readyStore();
          const row = await store.getVerdict(milestoneId);
          if (!row) return jsonError("No stored verdict for this milestone. Submit a delivery first.", 409);
          const verdict = row.payload as unknown as DeliveryVerdict;
          if (!shouldAutoCast({ outcome: verdict.outcome, confidence: verdict.confidence, agentMode: verdict.agentMode })) {
            return jsonError(
              `AI will not auto-vote: outcome ${verdict.outcome}, confidence ${verdict.confidence}, mode ${verdict.agentMode}. Threshold is ${minConfidence()}. A human arbiter can still vote.`,
              409,
            );
          }

          const env = { ...process.env } as Record<string, string | undefined>;
          const { program } = clientFromEnv(env, nodeWallet(kp));
          const acc = await fetchMilestone(program, hexToBytes(milestoneId));
          if (!acc) return jsonError("Milestone not found on-chain", 404);
          if (!acc.state || typeof acc.state !== "object" || !("disputed" in acc.state)) {
            return jsonError("Milestone is not in a disputed state", 409);
          }
          if (acc.arbiter.toBase58() !== kp.publicKey.toBase58()) {
            return jsonError(
              "This milestone's arbiter is not the configured AI arbiter. A human arbiter can still vote.",
              409,
            );
          }

          const release = verdict.outcome === "pass";
          const sig = await castDecision(program, kp.publicKey, acc.funder, hexToBytes(milestoneId), release, [kp]);
          return jsonOk({
            tx: sig,
            releaseToProvider: release,
            arbiter: aiArbiterPublicKey(),
            confidence: verdict.confidence,
            outcome: verdict.outcome,
            summary: verdict.summary,
            ...(reason ? { reason } : {}),
          });
        } catch (e) {
          const raw = (e as Error).message;
          return jsonError(friendlyOnchainMessage(raw), isAlreadyVoted(raw) ? 409 : 500);
        }
      },
    },
  },
});
