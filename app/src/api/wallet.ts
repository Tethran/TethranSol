// Signing helpers. On Solana, role actions are transactions (not EIP-712).
// Demo keypairs for provider/arbiter can be stored in this browser for a solo demo.
import { ApiError } from "./http";
import { Keypair } from "@solana/web3.js";
import { loadDemoKeys } from "@/solana/store";

export type SignRole = "operator" | "arbiter" | "provider";
export type Via = "wallet" | "demo";
export const DEMO_LABEL = "Signed with a demo key in this browser";

export const DEMO_SIGNER = "";

export async function demoSignerInfo(): Promise<{ roles: Record<SignRole, string>; label: string } | null> {
  const keys = loadDemoKeys();
  if (!keys) return null;
  return { roles: { operator: "", arbiter: keys.arbiter, provider: keys.provider }, label: DEMO_LABEL };
}

export function demoKeypair(role: "arbiter" | "provider"): Keypair | null {
  const keys = loadDemoKeys();
  if (!keys) return null;
  const secret = role === "arbiter" ? keys.arbiterSecret : keys.providerSecret;
  try {
    return Keypair.fromSecretKey(Uint8Array.from(secret));
  } catch {
    return null;
  }
}

export async function signAs(role: SignRole, _typed: unknown, via: Via): Promise<{ signer: string; signature: string; demo: boolean }> {
  if (via === "demo") {
    const kp = role === "operator" ? null : demoKeypair(role);
    if (!kp) throw new ApiError("DEMO_SIGNER", "No demo key for this role in this browser. Generate demo addresses when creating the contract.");
    return { signer: kp.publicKey.toBase58(), signature: "demo", demo: true };
  }
  throw new ApiError("USE_WALLET", "Sign this step with your connected Solana wallet.");
}

export const demoSettle = async (_milestoneId: string) => {
  throw new ApiError("USE_RELEASE", "Use the on-chain Release button.");
};
export const demoSetLimits = async () => {
  throw new ApiError("STUB", "Vault spending limits are not on Solana yet.");
};
