import { createFileRoute } from "@tanstack/react-router";
import { PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { clientFromEnv, nodeWallet, tokenBalance } from "@escrow";
import { demoEnabled, demoIdentities, loadDemoKey } from "@demo";
import { jsonOk, loadRootEnv } from "@store";

export const Route = createFileRoute("/api/demo/status")({
  server: {
    handlers: {
      GET: async () => {
        loadRootEnv();
        const enabled = demoEnabled();
        const identities = demoIdentities();
        if (!enabled || !identities) {
          return jsonOk({
            enabled: false,
            identities: null,
            balances: null,
            note: "Demo keypairs are not configured. Run npm run demo:init on localnet.",
          });
        }
        const kp = loadDemoKey("client")!;
        const { connection, mint } = clientFromEnv(process.env as Record<string, string | undefined>, nodeWallet(kp));
        const [clientSol, providerSol, arbiterSol, clientUsdc, providerUsdc] = await Promise.all([
          connection.getBalance(new PublicKey(identities.client)),
          connection.getBalance(new PublicKey(identities.provider)),
          connection.getBalance(new PublicKey(identities.arbiter)),
          tokenBalance(connection, mint, new PublicKey(identities.client)),
          tokenBalance(connection, mint, new PublicKey(identities.provider)),
        ]);
        return jsonOk({
          enabled: true,
          identities,
          balances: {
            clientSol: clientSol / LAMPORTS_PER_SOL,
            providerSol: providerSol / LAMPORTS_PER_SOL,
            arbiterSol: arbiterSol / LAMPORTS_PER_SOL,
            clientUsdc: Number(clientUsdc) / 1_000_000,
            providerUsdc: Number(providerUsdc) / 1_000_000,
          },
        });
      },
    },
  },
});
