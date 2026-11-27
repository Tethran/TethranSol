import { createFileRoute } from "@tanstack/react-router";
import { handlePayAction } from "@actions";

function viteEnv(): Record<string, string | undefined> {
  const cluster = import.meta.env.VITE_SOLANA_CLUSTER;
  const rpc = import.meta.env.VITE_SOLANA_RPC;
  const programId = import.meta.env.VITE_PROGRAM_ID;
  const mint = import.meta.env.VITE_USDC_MINT;
  return {
    VITE_SOLANA_CLUSTER: typeof cluster === "string" ? cluster : undefined,
    VITE_SOLANA_RPC: typeof rpc === "string" ? rpc : undefined,
    VITE_PROGRAM_ID: typeof programId === "string" ? programId : undefined,
    VITE_USDC_MINT: typeof mint === "string" ? mint : undefined,
  };
}

async function handle({ request }: { request: Request }) {
  return handlePayAction(request, viteEnv());
}

export const Route = createFileRoute("/api/actions/pay")({
  server: {
    handlers: {
      OPTIONS: handle,
      GET: handle,
      POST: handle,
    },
  },
});
