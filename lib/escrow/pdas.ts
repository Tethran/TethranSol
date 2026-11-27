import { PublicKey } from "@solana/web3.js";

export const CONFIG_SEED = Buffer.from("config");
export const MINT_SEED = Buffer.from("mint");
export const MILESTONE_SEED = Buffer.from("milestone");
export const VAULT_SEED = Buffer.from("vault");
export const RECEIPT_SEED = Buffer.from("receipt");

export function programPk(programId: string | PublicKey): PublicKey {
  return typeof programId === "string" ? new PublicKey(programId) : programId;
}

export function configPda(programId: string | PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([CONFIG_SEED], programPk(programId))[0];
}

export function mintPda(programId: string | PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([MINT_SEED], programPk(programId))[0];
}

export function milestonePda(programId: string | PublicKey, milestoneId: Buffer | Uint8Array | number[]): PublicKey {
  return PublicKey.findProgramAddressSync([MILESTONE_SEED, Buffer.from(milestoneId)], programPk(programId))[0];
}

export function vaultPda(programId: string | PublicKey, milestoneId: Buffer | Uint8Array | number[]): PublicKey {
  return PublicKey.findProgramAddressSync([VAULT_SEED, Buffer.from(milestoneId)], programPk(programId))[0];
}

export function receiptPda(programId: string | PublicKey, milestoneId: Buffer | Uint8Array | number[]): PublicKey {
  return PublicKey.findProgramAddressSync([RECEIPT_SEED, Buffer.from(milestoneId)], programPk(programId))[0];
}

export function allPdas(programId: string | PublicKey, milestoneId?: Buffer | Uint8Array | number[]) {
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
export function milestoneIdFromLabel(label: string): Buffer {
  const buf = Buffer.alloc(32);
  const src = Buffer.from(label);
  src.copy(buf, 0, 0, Math.min(32, src.length));
  return buf;
}
