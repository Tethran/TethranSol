import fs from "node:fs";
import { Keypair } from "@solana/web3.js";

export const DEFAULT_MIN_CONFIDENCE = 0.7;

export function minConfidence(): number {
  const n = Number(process.env["AI_ARBITER_MIN_CONFIDENCE"] ?? DEFAULT_MIN_CONFIDENCE);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : DEFAULT_MIN_CONFIDENCE;
}

/** Load the server-held AI arbiter keypair. Never log the secret. */
export function loadAiArbiter(): Keypair | null {
  const raw = (process.env["AI_ARBITER_SECRET"] ?? "").trim();
  const file = (process.env["AI_ARBITER_KEYPAIR"] ?? "").trim();
  try {
    if (raw) {
      if (raw.startsWith("[")) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
      // base58 secret is unusual; also accept a path mistakenly put in SECRET
      if (raw.endsWith(".json") && fs.existsSync(raw)) {
        const arr = JSON.parse(fs.readFileSync(raw, "utf8")) as number[];
        return Keypair.fromSecretKey(Uint8Array.from(arr));
      }
    }
    if (file && fs.existsSync(file)) {
      const arr = JSON.parse(fs.readFileSync(file, "utf8")) as number[];
      return Keypair.fromSecretKey(Uint8Array.from(arr));
    }
  } catch {
    return null;
  }
  return null;
}

export function aiArbiterPublicKey(): string | null {
  return loadAiArbiter()?.publicKey.toBase58() ?? null;
}

export function shouldAutoCast(input: { outcome: string; confidence: number; agentMode: string }): boolean {
  if (input.agentMode !== "live") return false;
  if (input.outcome !== "pass" && input.outcome !== "fail") return false;
  return input.confidence >= minConfidence();
}
