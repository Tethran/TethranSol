import * as anchor from "@anchor-lang/core";
import { Program, BN } from "@anchor-lang/core";
import { TethranEscrow } from "../target/types/tethran_escrow";
import { expect } from "chai";
import {
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  getAccount,
} from "@solana/spl-token";

const FEE_BPS = 500;
const MIN_TIMEOUT = 1; // 1 second so the timeout-refund test can wait
const DECIMALS = 6;

function mid(label: string): number[] {
  const buf = Buffer.alloc(32);
  Buffer.from(label).copy(buf);
  return Array.from(buf);
}

function pdas(programId: anchor.web3.PublicKey, milestoneId?: Buffer) {
  const [config] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    programId
  );
  const [mint] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("mint")],
    programId
  );
  const out: any = { config, mint };
  if (milestoneId) {
    const [milestone] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("milestone"), milestoneId],
      programId
    );
    const [vault] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), milestoneId],
      programId
    );
    const [receipt] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("receipt"), milestoneId],
      programId
    );
    out.milestone = milestone;
    out.vault = vault;
    out.receipt = receipt;
  }
  return out;
}

async function airdrop(
  connection: anchor.web3.Connection,
  pk: anchor.web3.PublicKey,
  lamports = 2 * anchor.web3.LAMPORTS_PER_SOL
) {
  const sig = await connection.requestAirdrop(pk, lamports);
  const latest = await connection.getLatestBlockhash();
  await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
}

async function tokenBalance(
  connection: anchor.web3.Connection,
  ata: anchor.web3.PublicKey
): Promise<bigint> {
  try {
    const acc = await getAccount(connection, ata);
    return acc.amount;
  } catch {
    return 0n;
  }
}

describe("tethran_escrow", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.tethranEscrow as Program<TethranEscrow>;
  const connection = provider.connection;
  const client = provider.wallet as anchor.Wallet;

  const feeRecipient = anchor.web3.Keypair.generate();
  const releaser = anchor.web3.Keypair.generate();
  const providerKp = anchor.web3.Keypair.generate();
  const arbiterKp = anchor.web3.Keypair.generate();

  const ids = pdas(program.programId);
  const clientAta = () =>
    getAssociatedTokenAddressSync(ids.mint, client.publicKey);
  const providerAta = () =>
    getAssociatedTokenAddressSync(ids.mint, providerKp.publicKey);
  const feeAta = () =>
    getAssociatedTokenAddressSync(ids.mint, feeRecipient.publicKey);
  const funderAta = () => clientAta();

  async function initializeOnce() {
    // Idempotent: skip if config already exists (same validator across tests).
    const info = await connection.getAccountInfo(ids.config);
    if (info) return;
    await program.methods
      .initialize(feeRecipient.publicKey, releaser.publicKey, FEE_BPS, new BN(MIN_TIMEOUT))
      .accountsPartial({
        authority: client.publicKey,
      })
      .rpc();
  }

  async function fundClient(amount: number | bigint) {
    await program.methods
      .mintTestUsdc(new BN(amount.toString()))
      .accountsPartial({
        payer: client.publicKey,
        recipient: client.publicKey,
      })
      .rpc();
  }

  async function createAndFund(label: string, amount: bigint, timeoutOffsetSec: number) {
    const milestoneId = Buffer.from(mid(label));
    const p = pdas(program.programId, milestoneId);
    const clock = await connection.getBlockTime(await connection.getSlot());
    const now = clock ?? Math.floor(Date.now() / 1000);
    const timeout = new BN(now + timeoutOffsetSec);
    await program.methods
      .createAndFund(
        Array.from(milestoneId) as any,
        providerKp.publicKey,
        arbiterKp.publicKey,
        new BN(amount.toString()),
        timeout,
        false,
        0
      )
      .accountsPartial({
        client: client.publicKey,
        clientAta: clientAta(),
      })
      .rpc();
    return { milestoneId, ...p, timeout };
  }

  before(async () => {
    await airdrop(connection, providerKp.publicKey);
    await airdrop(connection, arbiterKp.publicKey);
    await airdrop(connection, feeRecipient.publicKey);
    await initializeOnce();
  });

  it("happy path: fund, approve, release with 5% fee", async () => {
    const amount = 1_000_000n; // 1.000000 mock USDC
    const fee = 50_000n; // 5%
    const net = amount - fee;
    await fundClient(amount);
    const beforeClient = await tokenBalance(connection, clientAta());
    const created = await createAndFund("happy-path", amount, 3600);
    const afterFundClient = await tokenBalance(connection, clientAta());
    expect(afterFundClient).to.equal(beforeClient - amount);
    expect(await tokenBalance(connection, created.vault)).to.equal(amount);

    const ms = await program.account.milestone.fetch(created.milestone);
    expect(ms.state).to.deep.equal({ funded: {} });
    expect(ms.amount.toString()).to.equal(amount.toString());

    await program.methods
      .approve(Array.from(created.milestoneId) as any)
      .accountsPartial({ client: client.publicKey })
      .rpc();
    const approved = await program.account.milestone.fetch(created.milestone);
    expect(approved.state).to.deep.equal({ approved: {} });

    await program.methods
      .release(Array.from(created.milestoneId) as any)
      .accountsPartial({
        crank: client.publicKey,
        provider: providerKp.publicKey,
        feeRecipient: feeRecipient.publicKey,
      })
      .rpc();

    const released = await program.account.milestone.fetch(created.milestone);
    expect(released.state).to.deep.equal({ released: {} });
    expect(await tokenBalance(connection, created.vault)).to.equal(0n);
    expect(await tokenBalance(connection, providerAta())).to.equal(net);
    expect(await tokenBalance(connection, feeAta())).to.equal(fee);

    const receipt = await program.account.receipt.fetch(created.receipt);
    expect(receipt.holder.toBase58()).to.equal(providerKp.publicKey.toBase58());
    expect(receipt.amount.toString()).to.equal(amount.toString());
    expect(receipt.fee.toString()).to.equal(fee.toString());
    expect(receipt.client.toBase58()).to.equal(client.publicKey.toBase58());
    expect(receipt.disputed).to.equal(false);
    expect(receipt.onTime).to.equal(true);
    expect(Buffer.from(receipt.verdictHash).equals(Buffer.alloc(32))).to.equal(true);
  });

  it("dispute then 2-of-3 votes refund the funder in full", async () => {
    const amount = 2_000_000n;
    await fundClient(amount);
    const created = await createAndFund("dispute-refund", amount, 3600);
    const funderBefore = await tokenBalance(connection, funderAta());

    await program.methods
      .dispute(Array.from(created.milestoneId) as any)
      .accountsPartial({ party: client.publicKey })
      .rpc();
    expect((await program.account.milestone.fetch(created.milestone)).state).to.deep.equal({
      disputed: {},
    });

    await program.methods
      .castDecision(Array.from(created.milestoneId) as any, false)
      .accountsPartial({
        party: providerKp.publicKey,
        funder: client.publicKey,
      })
      .signers([providerKp])
      .rpc();
    expect((await program.account.milestone.fetch(created.milestone)).state).to.deep.equal({
      disputed: {},
    });

    await program.methods
      .castDecision(Array.from(created.milestoneId) as any, false)
      .accountsPartial({
        party: arbiterKp.publicKey,
        funder: client.publicKey,
      })
      .signers([arbiterKp])
      .rpc();

    const settled = await program.account.milestone.fetch(created.milestone);
    expect(settled.state).to.deep.equal({ refunded: {} });
    expect(await tokenBalance(connection, created.vault)).to.equal(0n);
    expect(await tokenBalance(connection, funderAta())).to.equal(funderBefore + amount);
  });

  it("dispute then 2-of-3 votes approve, then release pays provider and fee", async () => {
    const amount = 4_000_000n;
    const fee = 200_000n;
    const net = amount - fee;
    await fundClient(amount);
    const created = await createAndFund("dispute-release", amount, 3600);
    const providerBefore = await tokenBalance(connection, providerAta());
    const feeBefore = await tokenBalance(connection, feeAta());

    await program.methods
      .dispute(Array.from(created.milestoneId) as any)
      .accountsPartial({ party: client.publicKey })
      .rpc();

    await program.methods
      .castDecision(Array.from(created.milestoneId) as any, true)
      .accountsPartial({
        party: client.publicKey,
        funder: client.publicKey,
      })
      .rpc();

    await program.methods
      .castDecision(Array.from(created.milestoneId) as any, true)
      .accountsPartial({
        party: arbiterKp.publicKey,
        funder: client.publicKey,
      })
      .signers([arbiterKp])
      .rpc();

    expect((await program.account.milestone.fetch(created.milestone)).state).to.deep.equal({
      approved: {},
    });

    await program.methods
      .release(Array.from(created.milestoneId) as any)
      .accountsPartial({
        crank: client.publicKey,
        provider: providerKp.publicKey,
        feeRecipient: feeRecipient.publicKey,
      })
      .rpc();

    expect((await program.account.milestone.fetch(created.milestone)).state).to.deep.equal({
      released: {},
    });
    expect(await tokenBalance(connection, providerAta())).to.equal(providerBefore + net);
    expect(await tokenBalance(connection, feeAta())).to.equal(feeBefore + fee);
  });

  it("refunds the funder after timeout while still Funded", async () => {
    const amount = 3_000_000n;
    await fundClient(amount);
    const created = await createAndFund("timeout-refund", amount, 2);
    const funderBefore = await tokenBalance(connection, funderAta());

    // Wait until the on-chain clock is past the timeout.
    const deadline = created.timeout.toNumber() + 1;
    for (let i = 0; i < 20; i++) {
      const slot = await connection.getSlot();
      const t = (await connection.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
      if (t >= deadline) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    // One extra beat in case of clock skew.
    await new Promise((r) => setTimeout(r, 1500));

    await program.methods
      .refund(Array.from(created.milestoneId) as any)
      .accountsPartial({
        crank: client.publicKey,
        funder: client.publicKey,
      })
      .rpc();

    expect((await program.account.milestone.fetch(created.milestone)).state).to.deep.equal({
      refunded: {},
    });
    expect(await tokenBalance(connection, created.vault)).to.equal(0n);
    expect(await tokenBalance(connection, funderAta())).to.equal(funderBefore + amount);
  });

  it("provider submit_delivery records a verdict hash that release copies onto the receipt", async () => {
    const amount = 1_000_000n;
    const fee = 50_000n;
    await fundClient(amount);
    const created = await createAndFund("submit-delivery", amount, 3600);
    const hash = Buffer.alloc(32, 7);

    await program.methods
      .submitDelivery(Array.from(created.milestoneId) as any, Array.from(hash) as any)
      .accountsPartial({ provider: providerKp.publicKey })
      .signers([providerKp])
      .rpc();

    const delivered = await program.account.milestone.fetch(created.milestone);
    expect(Buffer.from(delivered.verdictHash).equals(hash)).to.equal(true);
    expect(delivered.deliveredAt.toNumber()).to.be.greaterThan(0);

    await program.methods
      .approve(Array.from(created.milestoneId) as any)
      .accountsPartial({ client: client.publicKey })
      .rpc();
    await program.methods
      .release(Array.from(created.milestoneId) as any)
      .accountsPartial({
        crank: client.publicKey,
        provider: providerKp.publicKey,
        feeRecipient: feeRecipient.publicKey,
      })
      .rpc();

    const receipt = await program.account.receipt.fetch(created.receipt);
    expect(Buffer.from(receipt.verdictHash).equals(hash)).to.equal(true);
    expect(receipt.onTime).to.equal(true);
    expect(receipt.disputed).to.equal(false);
    expect(receipt.client.toBase58()).to.equal(client.publicKey.toBase58());
  });

  it("rejects submit_delivery from a non-provider or with a zero hash", async () => {
    const amount = 1_000_000n;
    await fundClient(amount);
    const created = await createAndFund("submit-delivery-auth", amount, 3600);
    const hash = Buffer.alloc(32, 9);

    let failed = false;
    try {
      await program.methods
        .submitDelivery(Array.from(created.milestoneId) as any, Array.from(hash) as any)
        .accountsPartial({ provider: client.publicKey })
        .rpc();
    } catch {
      failed = true;
    }
    expect(failed).to.equal(true);

    failed = false;
    try {
      await program.methods
        .submitDelivery(Array.from(created.milestoneId) as any, Array.from(Buffer.alloc(32)) as any)
        .accountsPartial({ provider: providerKp.publicKey })
        .signers([providerKp])
        .rpc();
    } catch {
      failed = true;
    }
    expect(failed).to.equal(true);
  });

});
