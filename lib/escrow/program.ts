import * as anchor from "@anchor-lang/core";
import { BN, Program, type AnchorProvider, type Idl } from "@anchor-lang/core";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
  getAccount,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, type VersionedTransaction } from "@solana/web3.js";
import type { EscrowConfig } from "./config";
import { configFromEnv, defaultRpc, parseCluster, usdToBase } from "./config";
import { allPdas, mintPda } from "./pdas";
import idlJson from "./idl.json";
import type { TethranEscrow } from "./types";

const idl = idlJson as TethranEscrow;

export type WalletLike = {
  publicKey: PublicKey;
  signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>;
  signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]>;
};

export function nodeWallet(kp: Keypair): WalletLike {
  return {
    publicKey: kp.publicKey,
    async signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T> {
      if ("partialSign" in tx && typeof (tx as Transaction).partialSign === "function") {
        (tx as Transaction).partialSign(kp);
        return tx;
      }
      throw new Error("Versioned transactions are not used by this client");
    },
    async signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> {
      for (const tx of txs) await this.signTransaction(tx);
      return txs;
    },
  };
}

export function makeConnection(cfg: EscrowConfig): Connection {
  return new Connection(cfg.rpcUrl, "confirmed");
}

export function makeProvider(cfg: EscrowConfig, wallet: WalletLike, connection?: Connection): AnchorProvider {
  const conn = connection ?? makeConnection(cfg);
  return new anchor.AnchorProvider(conn, wallet as never, { commitment: "confirmed", skipPreflight: false });
}

export function makeProgram(provider: AnchorProvider): Program<TethranEscrow> {
  return new Program(idl as unknown as Idl, provider) as unknown as Program<TethranEscrow>;
}

export function resolvedMint(cfg: EscrowConfig): PublicKey {
  return cfg.usdcMint ? new PublicKey(cfg.usdcMint) : mintPda(cfg.programId);
}

async function confirm(connection: Connection, signature: string): Promise<string> {
  const latest = await connection.getLatestBlockhash();
  await connection.confirmTransaction({ signature, ...latest }, "confirmed");
  return signature;
}

export async function tokenBalance(connection: Connection, mint: PublicKey, owner: PublicKey): Promise<bigint> {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try {
    const acc = await getAccount(connection, ata);
    return acc.amount;
  } catch {
    return 0n;
  }
}

export type InitArgs = {
  feeRecipient: PublicKey;
  releaser: PublicKey;
  feeBps?: number;
  minTimeout?: number;
};

export async function initialize(program: Program<TethranEscrow>, authority: PublicKey, args: InitArgs): Promise<string> {
  const cfgPda = allPdas(program.programId);
  const info = await program.provider.connection.getAccountInfo(cfgPda.config);
  if (info) return ""; // already initialized
  const sig = await program.methods
    .initialize(args.feeRecipient, args.releaser, args.feeBps ?? 500, new BN(args.minTimeout ?? 1))
    .accountsPartial({ authority })
    .rpc();
  await confirm(program.provider.connection, sig);
  return sig;
}

export async function mintTestUsdc(
  program: Program<TethranEscrow>,
  payer: PublicKey,
  recipient: PublicKey,
  amount: bigint,
): Promise<string> {
  const sig = await program.methods
    .mintTestUsdc(new BN(amount.toString()))
    .accountsPartial({ payer, recipient })
    .rpc();
  await confirm(program.provider.connection, sig);
  return sig;
}

export type CreateAndFundArgs = {
  milestoneId: number[] | Uint8Array;
  provider: PublicKey;
  arbiter: PublicKey;
  amount: bigint;
  timeoutUnix: number;
  cardFunded?: boolean;
  holdSeconds?: number;
};

export async function createAndFund(program: Program<TethranEscrow>, client: PublicKey, args: CreateAndFundArgs): Promise<string> {
  const mint = resolvedMintFromProgram(program);
  const clientAta = getAssociatedTokenAddressSync(mint, client);
  const sig = await program.methods
    .createAndFund(
      Array.from(args.milestoneId) as number[],
      args.provider,
      args.arbiter,
      new BN(args.amount.toString()),
      new BN(args.timeoutUnix),
      args.cardFunded ?? false,
      args.holdSeconds ?? 0,
    )
    .accountsPartial({ client, clientAta })
    .rpc();
  await confirm(program.provider.connection, sig);
  return sig;
}

/** Build an unsigned create_and_fund transaction (payer = client). Does not send. */
export async function buildCreateAndFundTx(
  program: Program<TethranEscrow>,
  client: PublicKey,
  args: CreateAndFundArgs,
): Promise<Transaction> {
  const mint = resolvedMintFromProgram(program);
  const clientAta = getAssociatedTokenAddressSync(mint, client);
  const tx = await program.methods
    .createAndFund(
      Array.from(args.milestoneId) as number[],
      args.provider,
      args.arbiter,
      new BN(args.amount.toString()),
      new BN(args.timeoutUnix),
      args.cardFunded ?? false,
      args.holdSeconds ?? 0,
    )
    .accountsPartial({ client, clientAta })
    .transaction();
  const latest = await program.provider.connection.getLatestBlockhash();
  tx.feePayer = client;
  tx.recentBlockhash = latest.blockhash;
  return tx;
}

/** SPL Memo program (v1), indexed by explorers. */
export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

/** Unsigned transfer of `amount` base units to destOwner's ATA, plus a memo. Creates the dest ATA if needed. */
export async function buildTransferWithMemo(
  connection: Connection,
  payer: PublicKey,
  mint: PublicKey,
  destOwner: PublicKey,
  amount: bigint,
  memo: string,
): Promise<Transaction> {
  const fromAta = getAssociatedTokenAddressSync(mint, payer);
  const toAta = getAssociatedTokenAddressSync(mint, destOwner);
  const ixs: TransactionInstruction[] = [];
  const destInfo = await connection.getAccountInfo(toAta);
  if (!destInfo) {
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(payer, toAta, destOwner, mint));
  }
  ixs.push(createTransferInstruction(fromAta, toAta, payer, amount));
  ixs.push(new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
    data: Buffer.from(memo, "utf8"),
  }));
  const tx = new Transaction().add(...ixs);
  const latest = await connection.getLatestBlockhash();
  tx.feePayer = payer;
  tx.recentBlockhash = latest.blockhash;
  return tx;
}

export async function sendSigned(connection: Connection, signed: Transaction): Promise<string> {
  const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false });
  await confirm(connection, sig);
  return sig;
}

function resolvedMintFromProgram(program: Program<TethranEscrow>): PublicKey {
  return mintPda(program.programId);
}

export async function approve(program: Program<TethranEscrow>, client: PublicKey, milestoneId: number[] | Uint8Array): Promise<string> {
  const sig = await program.methods
    .approve(Array.from(milestoneId) as number[])
    .accountsPartial({ client })
    .rpc();
  await confirm(program.provider.connection, sig);
  return sig;
}

export async function dispute(program: Program<TethranEscrow>, party: PublicKey, milestoneId: number[] | Uint8Array, signers?: Keypair[]): Promise<string> {
  const builder = program.methods
    .dispute(Array.from(milestoneId) as number[])
    .accountsPartial({ party });
  const sig = signers && signers.length ? await builder.signers(signers).rpc() : await builder.rpc();
  await confirm(program.provider.connection, sig);
  return sig;
}

export async function castDecision(
  program: Program<TethranEscrow>,
  party: PublicKey,
  funder: PublicKey,
  milestoneId: number[] | Uint8Array,
  releaseToProvider: boolean,
  signers?: Keypair[],
): Promise<string> {
  const builder = program.methods
    .castDecision(Array.from(milestoneId) as number[], releaseToProvider)
    .accountsPartial({ party, funder });
  const sig = signers && signers.length ? await builder.signers(signers).rpc() : await builder.rpc();
  await confirm(program.provider.connection, sig);
  return sig;
}

export async function release(
  program: Program<TethranEscrow>,
  crank: PublicKey,
  provider: PublicKey,
  feeRecipient: PublicKey,
  milestoneId: number[] | Uint8Array,
): Promise<string> {
  const sig = await program.methods
    .release(Array.from(milestoneId) as number[])
    .accountsPartial({ crank, provider, feeRecipient })
    .rpc();
  await confirm(program.provider.connection, sig);
  return sig;
}

export async function refund(
  program: Program<TethranEscrow>,
  crank: PublicKey,
  funder: PublicKey,
  milestoneId: number[] | Uint8Array,
): Promise<string> {
  const sig = await program.methods
    .refund(Array.from(milestoneId) as number[])
    .accountsPartial({ crank, funder })
    .rpc();
  await confirm(program.provider.connection, sig);
  return sig;
}


export async function submitDelivery(
  program: Program<TethranEscrow>,
  provider: PublicKey,
  milestoneId: number[] | Uint8Array,
  verdictHash: number[] | Uint8Array,
  signers?: Keypair[],
): Promise<string> {
  const builder = program.methods
    .submitDelivery(Array.from(milestoneId) as number[], Array.from(verdictHash) as number[])
    .accountsPartial({ provider });
  const sig = signers && signers.length ? await builder.signers(signers).rpc() : await builder.rpc();
  await confirm(program.provider.connection, sig);
  return sig;
}

/** Receipt.holder sits after the 8-byte discriminator and 32-byte milestone id. */
export const RECEIPT_HOLDER_OFFSET = 8 + 32;

export async function fetchReceiptsByProvider(program: Program<TethranEscrow>, provider: PublicKey) {
  return program.account.receipt.all([
    { memcmp: { offset: RECEIPT_HOLDER_OFFSET, bytes: provider.toBase58() } },
  ]);
}

export async function fetchConfig(program: Program<TethranEscrow>) {
  const { config } = allPdas(program.programId);
  return program.account.config.fetch(config);
}

export async function fetchMilestone(program: Program<TethranEscrow>, milestoneId: number[] | Uint8Array) {
  const { milestone } = allPdas(program.programId, milestoneId);
  if (!milestone) throw new Error("milestone PDA missing");
  try {
    return await program.account.milestone.fetch(milestone);
  } catch {
    return null;
  }
}

export async function fetchReceipt(program: Program<TethranEscrow>, milestoneId: number[] | Uint8Array) {
  const { receipt } = allPdas(program.programId, milestoneId);
  if (!receipt) return null;
  try {
    return await program.account.receipt.fetch(receipt);
  } catch {
    return null;
  }
}

export function clientFromEnv(env: Record<string, string | undefined>, wallet: WalletLike) {
  const cfg = configFromEnv(env);
  const connection = makeConnection(cfg);
  const provider = makeProvider(cfg, wallet, connection);
  const program = makeProgram(provider);
  return { cfg, connection, provider, program, mint: resolvedMint(cfg) };
}

export { idl, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync, BN, defaultRpc, parseCluster, usdToBase };
