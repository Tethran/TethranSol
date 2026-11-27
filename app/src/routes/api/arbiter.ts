import { createFileRoute } from "@tanstack/react-router";
import { aiArbiterPublicKey, minConfidence } from "@delivery";
import { jsonOk, loadRootEnv } from "@store";

export const Route = createFileRoute("/api/arbiter")({
  server: {
    handlers: {
      GET: async () => {
        loadRootEnv();
        const publicKey = aiArbiterPublicKey();
        return jsonOk({
          configured: Boolean(publicKey),
          publicKey,
          minConfidence: minConfidence(),
        });
      },
    },
  },
});
