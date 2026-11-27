import { PublicKey, Transaction } from "@solana/web3.js";
import {
  configFromEnv,
  makeConnection,
  makeProgram,
  makeProvider,
  nodeWallet,
  resolvedMint,
  fetchMilestone,
  buildCreateAndFundTx,
  tokenBalance,
  type EscrowConfig,
} from "../escrow";
import { Keypair } from "@solana/web3.js";
import { ACTION_CORS, actionJson, actionOptions } from "./cors";
import { parsePayParams, amountUsdLabel, type PayActionParams } from "./params";

function envFrom(extra?: Record<string, string | undefined>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = { ...process.env };
  if (extra) Object.assign(out, extra);
  return out;
}

export function actionConfig(extra?: Record<string, string | undefined>): EscrowConfig {
  return configFromEnv(envFrom(extra));
}

function dummyProgram(cfg: EscrowConfig) {
  const connection = makeConnection(cfg);
  const program = makeProgram(makeProvider(cfg, nodeWallet(Keypair.generate()), connection));
  return { connection, program, mint: resolvedMint(cfg), cfg };
}

function originOf(req: Request): string {
  const u = new URL(req.url);
  const xfProto = req.headers.get("x-forwarded-proto");
  const xfHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (xfHost) return `${xfProto || u.protocol.replace(":", "")}://${xfHost}`;
  return u.origin;
}

export function actionsJsonBody() {
  return {
    rules: [
      { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
    ],
  };
}

export async function handlePayAction(req: Request, extraEnv?: Record<string, string | undefined>): Promise<Response> {
  if (req.method === "OPTIONS") return actionOptions();
  const url = new URL(req.url);
  let params: PayActionParams;
  try {
    params = parsePayParams(url);
  } catch (e) {
    return actionJson({ error: { message: (e as Error).message } }, 400);
  }
  const cfg = actionConfig(extraEnv);
  const { connection, program, mint } = dummyProgram(cfg);
  const origin = originOf(req);
  const icon = `${origin}/objects/03_escrow_vault.png`;
  const amountLabel = amountUsdLabel(params.amount);

  if (req.method === "GET") {
    const existing = await fetchMilestone(program, params.milestoneId);
    const disabled = existing !== null;
    return actionJson({
      type: "action",
      icon,
      title: `Pay ${params.title}`,
      description: disabled
        ? `This milestone is already funded on Solana (${cfg.cluster}).`
        : `Lock ${amountLabel} test USDC in Tethran escrow for “${params.title}”. Released to the freelancer only after you approve the work. 5% platform fee is taken on release, not added to what you pay.`,
      label: disabled ? "Already funded" : `Pay ${amountLabel}`,
      disabled,
      error: disabled ? { message: "This milestone is already funded." } : undefined,
      links: {
        actions: [
          {
            type: "transaction",
            href: url.pathname + url.search,
            label: disabled ? "Already funded" : `Pay ${amountLabel}`,
          },
        ],
      },
    });
  }

  if (req.method !== "POST") {
    return actionJson({ error: { message: "Method not allowed" } }, 405);
  }

  let account: PublicKey;
  try {
    const body = (await req.json()) as { account?: string };
    if (!body?.account) throw new Error("Missing account");
    account = new PublicKey(body.account);
    if (account.toBase58() !== body.account.trim()) throw new Error("Account is not a canonical Solana address");
  } catch (e) {
    return actionJson({ error: { message: (e as Error).message || "Invalid account" } }, 400);
  }

  if (params.client && !params.client.equals(account)) {
    return actionJson({
      error: { message: `This invoice is for ${params.client.toBase58()}. Connect that wallet to pay.` },
    }, 400);
  }

  const existing = await fetchMilestone(program, params.milestoneId);
  if (existing) {
    return actionJson({ error: { message: "This milestone is already funded." } }, 409);
  }

  const bal = await tokenBalance(connection, mint, account);
  if (bal < params.amount) {
    return actionJson({
      error: { message: `Not enough test USDC in this wallet to pay ${amountLabel}. Mint test USDC first, then try again.` },
    }, 400);
  }

  // If the URL's timeout is already too soon, extend so the blink still works.
  const now = Math.floor(Date.now() / 1000);
  const timeoutUnix = params.timeoutUnix >= now + 2 ? params.timeoutUnix : now + 7 * 24 * 3600;

  try {
    const tx = await buildCreateAndFundTx(program, account, {
      milestoneId: params.milestoneId,
      provider: params.provider,
      arbiter: params.arbiter,
      amount: params.amount,
      timeoutUnix,
    });
    const serialized = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
    const transaction = Buffer.from(serialized).toString("base64");
    return actionJson({
      type: "transaction",
      transaction,
      message: `Fund escrow for “${params.title}” (${amountLabel} test USDC).`,
    });
  } catch (e) {
    return actionJson({ error: { message: (e as Error).message || "Failed to build the transaction." } }, 500);
  }
}

export { ACTION_CORS, parsePayParams };
