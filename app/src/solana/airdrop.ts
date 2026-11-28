import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { readSession } from "./session";

/** Devnet-only: asks the public faucet for 1 SOL so a fresh wallet can pay transaction fees. */
export async function airdropSol(address: string): Promise<string> {
  const { connection, cfg } = readSession();
  if (cfg.cluster !== "devnet" && cfg.cluster !== "localnet") throw new Error("SOL airdrops only exist on devnet.");
  try {
    const sig = await connection.requestAirdrop(new PublicKey(address), LAMPORTS_PER_SOL);
    const latest = await connection.getLatestBlockhash();
    await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
    return sig;
  } catch {
    throw new Error("The devnet faucet is rate-limited right now. Use faucet.solana.com to get test SOL.");
  }
}
