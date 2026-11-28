import { createFileRoute } from "@tanstack/react-router";
import { PublicKey } from "@solana/web3.js";
import { clientKey, demoEnabled, loadDemoKey, rateLimit, type DemoRole } from "@demo";
import {
  approve,
  buildTransferWithMemo,
  castDecision,
  clientFromEnv,
  createAndFund,
  dispute,
  explorerTx,
  fetchConfig,
  hexToBytes,
  isMilestoneHex,
  isPubkey,
  mintTestUsdc,
  nodeWallet,
  refund,
  release,
  sendSigned,
  submitDelivery,
  tokenBalance,
  usdToBase,
} from "@escrow";
import { jsonError, jsonOk, loadRootEnv, readJson } from "@store";
import { friendlyOnchainMessage, isAlreadyVoted } from "@/lib/onchain-error";

const HEAVY = new Set(["mint", "fund", "cashout", "release"]);

export const Route = createFileRoute("/api/demo/action")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        loadRootEnv();
        if (!demoEnabled()) {
          return jsonError("Demo mode is not configured. Run npm run demo:init.", 503);
        }
        const ip = clientKey(request);
        const peek = await request.clone().json().catch(() => ({})) as { action?: string };
        const heavy = HEAVY.has(String(peek.action ?? ""));
        if (!rateLimit(`demo:${ip}`, 30, 60_000) || (heavy && !rateLimit(`demo-heavy:${ip}`, 8, 60_000))) {
          return jsonError("Too many demo requests from this address. Wait a minute and try again.", 429);
        }
        try {
          const body = await readJson<{
            action?: string;
            role?: DemoRole;
            milestoneId?: string;
            amountUsd?: number;
            provider?: string;
            arbiter?: string;
            timeoutUnix?: number;
            verdictHash?: string;
            releaseToProvider?: boolean;
            settlement?: string;
            memo?: string;
          }>(request);
          const action = String(body.action ?? "").trim();
          const role: DemoRole = body.role === "provider" || body.role === "arbiter" ? body.role : "client";
          const signer = loadDemoKey(role);
          const clientKp = loadDemoKey("client");
          const providerKp = loadDemoKey("provider");
          const arbiterKp = loadDemoKey("arbiter");
          if (!signer || !clientKp || !providerKp || !arbiterKp) {
            return jsonError("Demo keypairs are incomplete", 503);
          }
          const env = process.env as Record<string, string | undefined>;
          const session = clientFromEnv(env, nodeWallet(signer));
          const { program, connection, mint, cfg } = session;

          const mid = () => {
            const id = String(body.milestoneId ?? "").trim();
            if (!isMilestoneHex(id)) throw new Error("milestoneId must be the 32-byte hex id");
            return hexToBytes(id);
          };

          let sig = "";
          if (action === "mint") {
            const amount = usdToBase(Number(body.amountUsd) > 0 ? Number(body.amountUsd) : 100);
            sig = await mintTestUsdc(program, signer.publicKey, signer.publicKey, amount);
          } else if (action === "fund") {
            const amount = usdToBase(Number(body.amountUsd));
            if (amount <= 0n) return jsonError("amountUsd must be greater than zero");
            const timeoutUnix = Number(body.timeoutUnix) || Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
            const funded = clientFromEnv(env, nodeWallet(clientKp));
            // Keep the demo from running dry: the test mint is permissionless, so top the client
            // wallet up whenever it holds under $500 (or less than this milestone needs).
            try {
              const have = await tokenBalance(funded.connection, funded.mint, clientKp.publicKey);
              if (have < 500_000_000n || have < amount) {
                await mintTestUsdc(funded.program, clientKp.publicKey, clientKp.publicKey, 2_000_000_000n);
              }
            } catch {
              /* fall through; createAndFund reports the real error */
            }
            sig = await createAndFund(funded.program, clientKp.publicKey, {
              milestoneId: mid(),
              provider: providerKp.publicKey,
              arbiter: arbiterKp.publicKey,
              amount,
              timeoutUnix,
            });
          } else if (action === "submit") {
            const hash = String(body.verdictHash ?? "").trim();
            if (!isMilestoneHex(hash)) return jsonError("verdictHash must be 32-byte hex");
            sig = await submitDelivery(program, providerKp.publicKey, mid(), hexToBytes(hash), [providerKp]);
          } else if (action === "approve") {
            const asClient = clientFromEnv(env, nodeWallet(clientKp));
            sig = await approve(asClient.program, clientKp.publicKey, mid());
          } else if (action === "dispute") {
            const party = role === "provider" ? providerKp : clientKp;
            const { program: p } = clientFromEnv(env, nodeWallet(party));
            sig = await dispute(p, party.publicKey, mid(), [party]);
          } else if (action === "vote") {
            const party = role === "provider" ? providerKp : role === "arbiter" ? arbiterKp : clientKp;
            const { program: p } = clientFromEnv(env, nodeWallet(party));
            sig = await castDecision(
              p,
              party.publicKey,
              clientKp.publicKey,
              mid(),
              Boolean(body.releaseToProvider),
              [party],
            );
          } else if (action === "release") {
            const onchain = await fetchConfig(program);
            sig = await release(program, signer.publicKey, providerKp.publicKey, onchain.feeRecipient, mid());
          } else if (action === "refund") {
            sig = await refund(program, signer.publicKey, clientKp.publicKey, mid());
          } else if (action === "cashout") {
            const amount = usdToBase(Number(body.amountUsd));
            if (amount <= 0n) return jsonError("amountUsd must be greater than zero");
            let settlement: PublicKey;
            if (body.settlement && isPubkey(body.settlement)) settlement = new PublicKey(body.settlement);
            else {
              const onchain = await fetchConfig(program);
              settlement = onchain.feeRecipient;
            }
            const memo = (body.memo ?? "tethran:payout:demo").slice(0, 120);
            const { program: p, connection: conn, mint: m } = clientFromEnv(env, nodeWallet(providerKp));
            const tx = await buildTransferWithMemo(conn, providerKp.publicKey, m, settlement, amount, memo);
            tx.partialSign(providerKp);
            sig = await sendSigned(conn, tx);
            void p;
          } else {
            return jsonError("Unknown demo action");
          }

          return jsonOk({
            tx: sig,
            explorer: explorerTx(sig, cfg.cluster, cfg.rpcUrl),
            role,
            action,
          });
        } catch (e) {
          const raw = (e as Error).message;
          return jsonError(friendlyOnchainMessage(raw), isAlreadyVoted(raw) ? 409 : 500);
        }
      },
    },
  },
});
