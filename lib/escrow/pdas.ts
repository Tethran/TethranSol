import { PublicKey } from "@solana/web3.js";

const enc = new TextEncoder();

function seed(label: string): Uint8Array {
  return enc.encode(label);
}

function asBytes(id: Uint8Array | number[]): Uint8Array {
  return id instanceof Uint8Array ? id : Uint8Array.from(id);
}

export const CONFIG_SEED = seed("config");
export const MINT_SEED = seed("mint");
export const MILESTONE_SEED = seed("milestone");
export const VAULT_SEED = seed("vault");
export const RECEIPT_SEED = seed("receipt");

export function programPk(programId: string | PublicKey): PublicKey {
  return typeof programId === "string" ? new PublicKey(programId) : programId;
}

export function configPda(programId: string | PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([CONFIG_SEED], programPk(programId))[0];
}

export function mintPda(programId: string | PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([MINT_SEED], programPk(programId))[0];
}

export function milestonePda(programId: string | PublicKey, milestoneId: Uint8Array | number[]): PublicKey {
  return PublicKey.findProgramAddressSync([MILESTONE_SEED, asBytes(milestoneId)], programPk(programId))[0];
}

export function vaultPda(programId: string | PublicKey, milestoneId: Uint8Array | number[]): PublicKey {
  return PublicKey.findProgramAddressSync([VAULT_SEED, asBytes(milestoneId)], programPk(programId))[0];
}

export function receiptPda(programId: string | PublicKey, milestoneId: Uint8Array | number[]): PublicKey {
  return PublicKey.findProgramAddressSync([RECEIPT_SEED, asBytes(milestoneId)], programPk(programId))[0];
}

export function allPdas(programId: string | PublicKey, milestoneId?: Uint8Array | number[]) {
  const out: {
    config: PublicKey;
    mint: PublicKey;
    milestone?: PublicKey;
    vault?: PublicKey;
    receipt?: PublicKey;
  } = {
    config: configPda(programId),
    mint: mintPda(programId),
  };
  if (milestoneId) {
    out.milestone = milestonePda(programId, milestoneId);
    out.vault = vaultPda(programId, milestoneId);
    out.receipt = receiptPda(programId, milestoneId);
  }
  return out;
}

/** Deterministic 32-byte milestone id from a stable UTF-8 label (e.g. a UUID). */
export function milestoneIdFromLabel(label: string): Uint8Array {
  const out = new Uint8Array(32);
  const src = enc.encode(label);
  out.set(src.subarray(0, Math.min(32, src.length)));
  return out;
}
