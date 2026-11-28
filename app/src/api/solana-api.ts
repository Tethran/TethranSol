// Solana-backed API used by the screens. On-chain actions go through the shared escrow client.
// Contract metadata lives in this browser (localStorage). The Tethran HTTP backend is optional and unused here.
import { PublicKey } from "@solana/web3.js";
import {
  fetchConfig,
  fetchMilestone,
  fetchReceipt,
  fetchReceiptsByProvider,
  mintTestUsdc,
  createAndFund,
  approve as onchainApprove,
  dispute as onchainDispute,
  castDecision,
  release as onchainRelease,
  refund as onchainRefund,
  submitDelivery as onchainSubmitDelivery,
  tokenBalance,
  usdToBase,
  baseToUsd,
  explorerTx,
  explorerAccount,
  samePubkey,
  platformFeeBase,
  buildTransferWithMemo,
  sendSigned,
  isPubkey,
  bytesToHex,
  isMilestoneHex,
  hexToBytes,
} from "@escrow";
import { buildPayActionUrl, dialToUrl } from "@actions";
import { activeOffRampProvider, findBank, isNuban, type CashOutQuote } from "@offramp";
import { ApiError } from "./http";
import { friendlyOnchainMessage, isAlreadyVoted } from "@/lib/onchain-error";
import type {
  ApprovalItem, AuditEntry, Contract, Country, Dispute, IdentityHold, Invoice, Limits, Milestone,
  MilestoneStatus, Earnings, Proposal, Receipt, ReconRow, WalletActivity, WalletReview,
} from "./types";
import { findMilestone, loadContracts, loadDemoKeys, newId, patchMilestone, randomMilestoneId, upsertContract, type StoredContract, type StoredMilestone } from "@/solana/store";
import { receiptTitle } from "@demo";
import { getConfig, readSession, requireWallet } from "@/solana/session";
import { appPublicOrigin, envSettlement } from "@/solana/env";
import { demoKeypair, type Via } from "./wallet";
import { badgeScore } from "@market";
import { demoAction, enterDemo, isDemoActive, readDemo } from "@/solana/demo";
import { invoiceNumber } from "@/lib/program";
import { contractShareUrl } from "@/solana/share";

export const PROVIDER_ID = "prov-demo";
export const EARNINGS_ID = "tethran_earnings";
export const WALLET_USERS = [
  { role: "client", name: "Connected wallet", as: "client" },
  { role: "payee_amara", name: "Connected wallet", as: "freelancer" },
] as const;
export type WalletUser = (typeof WALLET_USERS)[number]["role"];

const chainStatus = (state: unknown, deliveredAt?: { toNumber?: () => number } | number | null): MilestoneStatus | null => {
  if (!state || typeof state !== "object") return null;
  if ("funded" in state) {
    const ts = deliveredAt && typeof deliveredAt === "object" && typeof deliveredAt.toNumber === "function"
      ? deliveredAt.toNumber()
      : Number(deliveredAt ?? 0);
    return ts > 0 ? "In review" : "Funded";
  }
  if ("approved" in state) return "Approved";
  if ("disputed" in state) return "Disputed";
  if ("released" in state) return "Paid out";
  if ("refunded" in state) return "Refunded";
  return null;
};

function screenMilestone(c: StoredContract, m: StoredMilestone, onchainState: MilestoneStatus | null): Milestone {
  const live = onchainState !== null;
  const status: MilestoneStatus = onchainState ?? "Draft";
  const fee = Number((platformFeeBase(usdToBase(m.amountUsd)) * 100n) / 1_000_000n) / 100;
  const row: Milestone = {
    id: m.id,
    contractId: c.id,
    title: m.title,
    amount: m.amountUsd,
    fee,
    status,
    criteria: m.criteria,
    dueDate: m.dueDate,
    evidence: m.evidence,
    live,
    escrowTx: m.fundTx ?? null,
    releaseTx: m.releaseTx ?? null,
  };
  if (m.releaseTx) {
    row.payouts = [
      { to: c.providerName, amount: Number((m.amountUsd * 0.95).toFixed(2)), rail: "usdc", simulated: false, tx: m.releaseTx, status: "confirmed" },
      { to: "Tethran earnings (5%)", amount: Number((m.amountUsd * 0.05).toFixed(2)), rail: "usdc", simulated: false, tx: m.releaseTx, status: "confirmed", platformFee: true },
    ];
  }
  return row;
}

function screenContract(c: StoredContract, statuses: Map<string, MilestoneStatus | null>): Contract {
  return {
    id: c.id,
    title: c.title,
    provider: c.providerName,
    client: c.clientName,
    country: c.country,
    createdAt: c.createdAt,
    status: "open",
    milestones: c.milestones.map((m) => screenMilestone(c, m, statuses.get(m.id) ?? null)),
  };
}

async function statusesFor(cs: StoredContract[]): Promise<Map<string, MilestoneStatus | null>> {
  const { program } = readSession();
  const map = new Map<string, MilestoneStatus | null>();
  await Promise.all(cs.flatMap((c) => c.milestones.map(async (m) => {
    const acc = await fetchMilestone(program, m.milestoneId);
    map.set(m.id, chainStatus(acc?.state ?? null, acc?.deliveredAt ?? null));
  })));
  return map;
}

async function contracts(): Promise<Contract[]> {
  const stored = loadContracts();
  const st = await statusesFor(stored);
  return stored.map((c) => screenContract(c, st));
}

function invoiceFrom(c: StoredContract, m: StoredMilestone, paid: boolean): Invoice {
  return {
    id: m.invoiceId,
    contractId: c.id,
    milestoneId: m.id,
    number: `TH-${m.invoiceId.slice(-8).toUpperCase()}`,
    amount: m.amountUsd,
    fee: Number((m.amountUsd * 0.05).toFixed(2)),
    feePaidBy: "provider",
    status: paid ? "Paid" : "Unpaid",
    payLink: contractShareUrl(c),
    issuedAt: c.createdAt.slice(0, 10),
    provider: c.providerName,
    client: c.clientName,
    title: m.title,
  };
}

async function connectedBalance(): Promise<number | null> {
  const s = readSession();
  if (!s.wallet) return null;
  const raw = await tokenBalance(s.connection, s.mint, s.wallet.publicKey);
  return baseToUsd(raw);
}

export const api = {
  listContracts: contracts,
  getContract: async (id: string) => (await contracts()).find((c) => c.id === id) ?? null,

  getMilestone: async (id: string) => {
    const hit = findMilestone(id);
    if (!hit) return null;
    const { program } = readSession();
    const acc = await fetchMilestone(program, hit.milestone.milestoneId);
    const st = chainStatus(acc?.state ?? null, acc?.deliveredAt ?? null);
    const row = screenMilestone(hit.contract, hit.milestone, st);
    if (hit.milestone.deliveryCheck) row.deliveryCheck = hit.milestone.deliveryCheck;
    row.disputed = Boolean(acc?.disputed) || st === "Disputed";
    if (acc) {
      row.votes = {
        client: acc.clientVote == null ? null : Boolean(acc.clientVote),
        provider: acc.providerVote == null ? null : Boolean(acc.providerVote),
        arbiter: acc.arbiterVote == null ? null : Boolean(acc.arbiterVote),
      };
    }
    if (hit.milestone.disputeReason) row.disputeReason = hit.milestone.disputeReason;
    if (hit.milestone.aiArbiter) row.aiArbiter = hit.milestone.aiArbiter;
    // A different browser (the client's, say) has no local delivery check: load the stored verdict by milestone id.
    if (!row.deliveryCheck && acc && Number(acc.deliveredAt ?? 0) > 0) {
      try {
        type VerdictDoc = { githubUrl?: string; liveUrl?: string; notes?: string; hash?: string; checks?: import("./types").DeliveryCheck["checks"]; agentMode?: string; at?: string; confidence?: number; outcome?: string; summary?: string; sources?: import("./types").DeliveryCheck["sources"]; error?: string };
        const stored = await api.getVerdict(bytesToHex(hit.milestone.milestoneId)) as null | { hash?: string; payload?: VerdictDoc | string };
        const raw = stored?.payload;
        const doc: VerdictDoc | null = typeof raw === "string" ? (JSON.parse(raw) as VerdictDoc) : raw ?? null;
        const v = doc ? { ...doc, hash: doc.hash ?? stored?.hash } : null;
        if (doc && (row.evidence?.length ?? 0) === 0 && (doc.githubUrl || doc.liveUrl || doc.notes)) {
          row.evidence = [{
            id: 1,
            note: [doc.githubUrl && `GitHub: ${doc.githubUrl}`, doc.liveUrl && `Live: ${doc.liveUrl}`, doc.notes].filter(Boolean).join("\n"),
            link: doc.liveUrl || doc.githubUrl || null,
            at: doc.at ?? "",
            files: [],
          }];
        }
        if (v && (v.checks?.length ?? 0) > 0) {
          row.deliveryCheck = {
            checks: v.checks ?? [], agentMode: v.agentMode ?? null, error: v.error ?? null, at: v.at ?? "",
            ...(v.hash ? { hash: v.hash } : {}), ...(v.confidence != null ? { confidence: v.confidence } : {}),
            ...(v.outcome ? { outcome: v.outcome } : {}), ...(v.summary ? { summary: v.summary } : {}),
            ...(v.sources && v.sources.length ? { sources: v.sources } : {}),
          };
        }
      } catch { /* verdict document is optional; the hash is on-chain */ }
    }
    row.parties = { client: hit.contract.client, provider: hit.contract.provider, arbiter: hit.contract.arbiter };
    return {
      milestone: row,
      contract: screenContract(hit.contract, new Map([[hit.milestone.id, st]])),
      proposal: null as Proposal | null,
      history: [] as Proposal[],
    };
  },

  setMilestoneStatus: async (id: string, status: MilestoneStatus, opts?: { reason?: string }) => {
    const hit = findMilestone(id);
    if (!hit) throw new ApiError("NOT_FOUND", "Milestone not found.");
    const hex = bytesToHex(hit.milestone.milestoneId);
    if (isDemoActive()) {
      if (status === "Approved") {
        const r = await demoAction({ action: "approve", milestoneId: hex });
        patchMilestone(id, { approveTx: r.tx });
        return { tx: r.tx, explorer: r.explorer };
      }
      if (status === "Disputed") {
        const role = readDemo().role === "provider" ? "provider" : "client";
        const r = await demoAction({ action: "dispute", role, milestoneId: hex });
        const reason = (opts?.reason ?? "").trim();
        patchMilestone(id, { disputeTx: r.tx, ...(reason ? { disputeReason: reason } : {}) });
        return { tx: r.tx, explorer: r.explorer };
      }
      throw new ApiError("UNSUPPORTED", "Only approve or dispute can be done here.");
    }
    const { session, wallet } = requireWallet();
    if (!samePubkey(wallet.publicKey.toBase58(), hit.contract.client) && status === "Approved") {
      throw new ApiError("NOT_THE_CLIENT", "Only the client's wallet can approve or dispute.");
    }
    if (status === "Approved") {
      const sig = await onchainApprove(session.program, wallet.publicKey, hit.milestone.milestoneId);
      patchMilestone(id, { approveTx: sig });
      return { tx: sig, explorer: explorerTx(sig, session.cfg.cluster, session.cfg.rpcUrl) };
    }
    if (status === "Disputed") {
      const sig = await onchainDispute(session.program, wallet.publicKey, hit.milestone.milestoneId);
      const reason = (opts?.reason ?? "").trim();
      patchMilestone(id, { disputeTx: sig, ...(reason ? { disputeReason: reason } : {}) });
      return { tx: sig, explorer: explorerTx(sig, session.cfg.cluster, session.cfg.rpcUrl) };
    }
    throw new ApiError("UNSUPPORTED", "Only approve or dispute can be done here.");
  },

  addEvidence: async (id: string, input: { note?: string; link?: string; files?: File[] }) => {
    const hit = findMilestone(id);
    if (!hit) throw new ApiError("NOT_FOUND", "Milestone not found.");
    const item: import("./types").EvidenceItem = {
      id: Date.now(),
      note: input.note ?? "",
      link: input.link ?? null,
      at: new Date().toISOString(),
      files: (input.files ?? []).map((f, i) => ({ id: i, name: f.name, size: f.size, mime: f.type, sha256: "", url: "" })),
    };
    patchMilestone(id, { evidence: [...hit.milestone.evidence, item] });
  },
  evidenceSummary: async (id: string) => {
    const hit = findMilestone(id);
    if (!hit || hit.milestone.evidence.length === 0) return "";
    return hit.milestone.evidence.map((e) => e.note).filter(Boolean).join("\n");
  },

  listInvoices: async () => {
    const stored = loadContracts();
    const st = await statusesFor(stored);
    return stored.flatMap((c) => c.milestones.map((m) => invoiceFrom(c, m, st.get(m.id) !== null && st.get(m.id) !== "Draft")));
  },
  getInvoice: async (id: string) => {
    const hit = findMilestone(id);
    if (!hit) return null;
    const { program } = readSession();
    const acc = await fetchMilestone(program, hit.milestone.milestoneId);
    return invoiceFrom(hit.contract, hit.milestone, acc !== null);
  },
  payInvoice: async (id: string, _method = "connected") => {
    const hit = findMilestone(id);
    if (!hit) throw new ApiError("NOT_FOUND", "Invoice not found.");
    const timeout = hit.milestone.timeout || Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
    const hex = bytesToHex(hit.milestone.milestoneId);
    if (isDemoActive()) {
      const r = await demoAction({ action: "fund", milestoneId: hex, amountUsd: hit.milestone.amountUsd, timeoutUnix: timeout });
      patchMilestone(id, { fundTx: r.tx });
      return { simulated: false, tx: r.tx, explorer: r.explorer };
    }
    const { session, wallet } = requireWallet();
    if (!samePubkey(wallet.publicKey.toBase58(), hit.contract.client)) {
      throw new ApiError("NOT_THE_CLIENT", "Only the client's wallet can fund this milestone.");
    }
    const sig = await createAndFund(session.program, wallet.publicKey, {
      milestoneId: hit.milestone.milestoneId,
      provider: new PublicKey(hit.contract.provider),
      arbiter: new PublicKey(hit.contract.arbiter),
      amount: usdToBase(hit.milestone.amountUsd),
      timeoutUnix: timeout,
    });
    patchMilestone(id, { fundTx: sig });
    return { simulated: false, tx: sig, explorer: explorerTx(sig, session.cfg.cluster, session.cfg.rpcUrl) };
  },

  listReceipts: async (): Promise<Receipt[]> => {
    const stored = loadContracts();
    const { program, cfg } = readSession();
    const out: Receipt[] = [];
    for (const c of stored) {
      for (const m of c.milestones) {
        const rec = await fetchReceipt(program, m.milestoneId);
        if (!rec) continue;
        out.push(receiptFrom(c, m, rec, cfg.cluster));
      }
    }
    return out;
  },
  getReceipt: async (id: string): Promise<Receipt | null> => {
    const { program, cfg } = readSession();
    const hit = findMilestone(id);
    if (hit) {
      const rec = await fetchReceipt(program, hit.milestone.milestoneId);
      if (!rec) return null;
      return receiptFrom(hit.contract, hit.milestone, rec, cfg.cluster, hit.milestone.releaseTx);
    }
    if (!isMilestoneHex(id)) return null;
    const rec = await fetchReceipt(program, hexToBytes(id));
    if (!rec) return null;
    const ms = await fetchMilestone(program, hexToBytes(id));
    return receiptFromChain(id, rec, ms, cfg.cluster);
  },
  verifyReceipt: async (id: string) => {
    const r = await api.getReceipt(id);
    return { valid: r !== null };
  },

  listRecon: async (): Promise<ReconRow[]> => {
    const stored = loadContracts();
    const st = await statusesFor(stored);
    return stored.flatMap((c) => c.milestones.map((m) => {
      const status = st.get(m.id);
      const complete = status === "Paid out" || status === "Refunded";
      return {
        id: m.id,
        invoice: m.invoiceId,
        payment: m.fundTx ? m.fundTx.slice(0, 12) : null,
        escrow: m.fundTx ? m.fundTx.slice(0, 12) : null,
        payout: m.releaseTx ? m.releaseTx.slice(0, 12) : null,
        receipt: status === "Paid out" ? "on-chain" : null,
        country: c.country,
        amount: m.amountUsd,
        platformFee: Number((m.amountUsd * 0.05).toFixed(2)),
        complete: !!complete,
        gaps: complete ? [] : ["Awaiting on-chain settlement"],
      };
    }));
  },

  getTestUsdt: async (address: string) => {
    if (isDemoActive()) {
      const r = await demoAction({ action: "mint", amountUsd: 100, role: readDemo().role });
      return { tx_hash: r.tx, note: "100 test USDC minted to the demo wallet.", explorer: r.explorer };
    }
    const { session, wallet } = requireWallet();
    const sig = await mintTestUsdc(session.program, wallet.publicKey, new PublicKey(address), usdToBase(100));
    return { tx_hash: sig, note: `100 test USDC minted on ${session.cfg.cluster}.`, explorer: explorerTx(sig, session.cfg.cluster, session.cfg.rpcUrl) };
  },
  depositCall: async (milestoneId: string) => {
    const hit = findMilestone(milestoneId);
    if (!hit) throw new ApiError("NOT_FOUND", "Milestone not found.");
    const cfg = getConfig();
    return {
      amountUsd: hit.milestone.amountUsd,
      from: hit.contract.client,
      recipient: { address: hit.contract.provider, name: "Escrow vault (freelancer is paid on release)" },
      token_symbol: "test USDC",
      cluster: cfg.cluster,
    };
  },
  approveCall: async () => {
    throw new ApiError("STUB", "Approval is a Solana transaction from the milestone page.");
  },
  confirmDeposit: async (_id: string, txHash: string) => ({ tx_hash: txHash }),

  emails: async (): Promise<{
    configured: boolean; provider: string | null; dailyCap: number; sentToday: number;
    items: { id: number; to: string; subject: string; status: string; providerMessageId: string | null; error: string | null; createdAt: string; attempts: number; invoiceId: string | null; payUrl: string | null }[];
  }> => ({ configured: false, provider: null, dailyCap: 0, sentToday: 0, items: [] }),
  retryEmail: async (_id: number) => {
    throw new ApiError("STUB", "Invoice email is not wired in the Solana demo.");
  },
  notifications: async (_role?: string): Promise<{ unread: number; items: { id: number; type: string; title: string; body: string; link: string; created_at: string; read_at: string | null }[] }> => ({ unread: 0, items: [] }),
  markNotificationRead: async (_id: number, _role?: string) => ({}),
  markAllNotificationsRead: async (_role?: string) => ({}),

  earnings: async (): Promise<Earnings> => {
    const { program, connection, mint, cfg } = readSession();
    try {
      const onchain = await fetchConfig(program);
      const bal = await tokenBalance(connection, mint, onchain.feeRecipient);
      const stored = loadContracts();
      const lines = stored.flatMap((c) => c.milestones.filter((m) => m.releaseTx).map((m) => ({
        milestoneId: m.id, title: m.title, gross: m.amountUsd, fee: Number((m.amountUsd * 0.05).toFixed(2)),
        tx: m.releaseTx ?? null, status: "confirmed", at: c.createdAt,
      })));
      return {
        label: "Platform fee (5%)",
        address: onchain.feeRecipient.toBase58(),
        balance: baseToUsd(bal),
        totalCollected: lines.reduce((n, l) => n + l.fee, 0),
        lines,
      };
    } catch {
      return { label: "Platform fee (5%)", address: null, balance: null, totalCollected: 0, lines: [] };
    }
  },
  reconCsvUrl: () => "",

  listApprovals: async (): Promise<ApprovalItem[]> => [],
  listIdentityHolds: async (): Promise<IdentityHold[]> => [],
  decideApproval: async () => {
    throw new ApiError("STUB", "The operator vault is not on Solana this weekend. Escrow releases pay the freelancer directly.");
  },
  decideIdentity: async () => {
    throw new ApiError("STUB", "Identity hold is not enforced on-chain in this port.");
  },
  listAudit: async (): Promise<AuditEntry[]> => [],
  getLimits: async (): Promise<Limits> => ({
    perPayment: 0, softLimit: 0, daily: 0, taxReservePercent: 0, confidenceThreshold: 0, approvedPayees: [], version: 0,
  }),

  listDisputes: async (): Promise<Dispute[]> => {
    const stored = loadContracts();
    const { program } = readSession();
    const out: Dispute[] = [];
    for (const c of stored) {
      for (const m of c.milestones) {
        const acc = await fetchMilestone(program, m.milestoneId);
        if (!acc || !("disputed" in (acc.state as object))) continue;
        out.push({
          milestoneId: m.id,
          title: m.title,
          amount: m.amountUsd,
          timeout: Number(acc.timeout),
          attestations: [
            acc.clientVote !== null ? { signer: acc.client.toBase58(), kind: 0, releaseToProvider: !!acc.clientVote, at: "" } : null,
            acc.providerVote !== null ? { signer: acc.provider.toBase58(), kind: 1, releaseToProvider: !!acc.providerVote, at: "" } : null,
            acc.arbiterVote !== null ? { signer: acc.arbiter.toBase58(), kind: 2, releaseToProvider: !!acc.arbiterVote, at: "" } : null,
          ].filter(Boolean) as Dispute["attestations"],
        });
      }
    }
    return out;
  },

  arbiterVote: async (milestoneId: string, releaseToProvider: boolean, via: Via = "wallet") => {
    return vote(milestoneId, releaseToProvider, via, "arbiter");
  },
  clientVote: async (milestoneId: string, releaseToProvider: boolean) => {
    return vote(milestoneId, releaseToProvider, "wallet", "client");
  },
  providerVote: async (milestoneId: string, releaseToProvider: boolean) => {
    return vote(milestoneId, releaseToProvider, "wallet", "provider");
  },

  createContract: async (input: {
    clientName: string;
    clientEmail: string;
    country: Country;
    milestones: { title: string; amountUsd: number; criteria: string }[];
    clientWallet?: WalletUser | "external";
    providerAddress?: string;
    arbiterAddress?: string;
    providerName?: string;
  }, _via: Via = "wallet") => {
    const demo = isDemoActive() ? readDemo() : null;
    const walletAddr = demo?.identities?.client ?? requireWallet().wallet.publicKey.toBase58();
    const { isPubkey, parsePubkey } = await import("@escrow");
    const { generateDemoKeys } = await import("@/solana/store");
    let providerAddr = (input.providerAddress ?? "").trim();
    let arbiterAddr = (input.arbiterAddress ?? "").trim();
    if (demo?.identities) {
      if (!providerAddr) providerAddr = demo.identities.provider;
      if (!arbiterAddr) arbiterAddr = demo.identities.arbiter;
    }
    if (!providerAddr || !arbiterAddr) {
      const keys = generateDemoKeys();
      if (!providerAddr) providerAddr = keys.provider;
      if (!arbiterAddr) arbiterAddr = keys.arbiter;
    }
    parsePubkey(providerAddr, "Provider address");
    parsePubkey(arbiterAddr, "Arbiter address");
    const id = newId("ct");
    const contract: StoredContract = {
      id,
      title: input.milestones[0]?.title ?? "Contract",
      providerName: input.providerName ?? "Freelancer",
      clientName: input.clientName,
      clientEmail: input.clientEmail,
      client: walletAddr,
      provider: providerAddr,
      arbiter: arbiterAddr,
      country: input.country,
      createdAt: new Date().toISOString(),
      milestones: input.milestones.map((m) => {
        const mid = newId("ms");
        const invoiceId = newId("inv");
        return {
          id: mid,
          milestoneId: randomMilestoneId(),
          title: m.title,
          amountUsd: m.amountUsd,
          criteria: m.criteria,
          dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
          invoiceId,
          evidence: [],
          timeout: Math.floor(Date.now() / 1000) + 7 * 24 * 3600,
        };
      }),
    };
    upsertContract(contract);
    return { contractId: id, invoiceId: contract.milestones[0]?.invoiceId };
  },

  demoSigner: async () => {
    const keys = loadDemoKeys();
    if (!keys) return null;
    return { roles: { operator: "", arbiter: keys.arbiter, provider: keys.provider }, label: "Signed with a demo key in this browser" };
  },
  demoSettle: async (milestoneId: string) => {
    const hit = findMilestone(milestoneId);
    if (!hit) throw new ApiError("NOT_FOUND", "Milestone not found.");
    if (isDemoActive()) {
      const r = await demoAction({ action: "release", milestoneId: bytesToHex(hit.milestone.milestoneId) });
      patchMilestone(milestoneId, { releaseTx: r.tx });
      return { tx: r.tx, explorer: r.explorer };
    }
    const { session, wallet } = requireWallet();
    const onchain = await fetchConfig(session.program);
    const sig = await onchainRelease(session.program, wallet.publicKey, new PublicKey(hit.contract.provider), onchain.feeRecipient, hit.milestone.milestoneId);
    patchMilestone(milestoneId, { releaseTx: sig });
    return { tx: sig, explorer: explorerTx(sig, session.cfg.cluster, session.cfg.rpcUrl) };
  },
  setLimits: async () => {
    throw new ApiError("STUB", "Vault spending limits are not part of the Solana escrow program.");
  },
  vaultCheck: async () => ({ ok: true, reason: "", perTxCap: 0, policyVersion: 0 }),
  wallets: async () => ({ wallets: [] }),
  reviewTransfer: async (): Promise<WalletReview> => {
    throw new ApiError("STUB", "WDK send is not available on Solana.");
  },
  sendTransfer: async () => {
    throw new ApiError("STUB", "WDK send is not available on Solana.");
  },
  transferStatus: async () => ({}),
  payerWallet: async (_id?: string) => {
    const bal = await connectedBalance();
    return { name: "Connected wallet", balance: bal };
  },
  walletBalance: async (_role?: WalletUser) => connectedBalance(),
  walletActivity: async (_role?: WalletUser): Promise<WalletActivity[]> => {
    const stored = loadContracts();
    const out: WalletActivity[] = [];
    for (const c of stored) {
      for (const m of c.milestones) {
        if (m.fundTx) out.push({ kind: "send", direction: "out", amount: m.amountUsd, at: c.createdAt, txHash: m.fundTx, detail: `Funded escrow for ${m.title}`, simulated: false });
        if (m.releaseTx) out.push({ kind: "payout", direction: "in", amount: Number((m.amountUsd * 0.95).toFixed(2)), at: c.createdAt, txHash: m.releaseTx, detail: `Released ${m.title} (net of 5% fee)`, simulated: false });
      }
    }
    return out;
  },
  addFunds: async (_role: WalletUser, usd: number, _idem?: string) => {
    const { session, wallet } = requireWallet();
    const sig = await mintTestUsdc(session.program, wallet.publicKey, wallet.publicKey, usdToBase(usd));
    return { tx: sig, explorer: explorerTx(sig, session.cfg.cluster, session.cfg.rpcUrl) };
  },
  providerBalance: async () => connectedBalance(),
  provider: async () => {
    const stored = loadContracts()[0];
    const { cfg, mint } = readSession();
    return {
      provider_id: PROVIDER_ID,
      chain_id: 0,
      vault: "",
      operator: "",
      provider_address: stored?.provider ?? "",
      payees: [] as { payee_id: string; name: string; rail: string; simulated: boolean }[],
      cluster: cfg.cluster,
      mint: mint.toBase58(),
    };
  },
  countryProfiles: async () => ([
    { code: "NG", name: "Nigeria", currency: "NGN", tax_identifiers: [{ field: "TIN", label: "Tax Identification Number (TIN)", required: true }], tax_rates: [] as { name: string; rate_bps: number }[], payout_rails: ["bank", "usdc"], note: "USDC in, cash out to naira coming next." },
    { code: "KE", name: "Kenya", currency: "KES", tax_identifiers: [{ field: "KRA_PIN", label: "KRA PIN", required: true }], tax_rates: [] as { name: string; rate_bps: number }[], payout_rails: ["mpesa", "bank", "usdc"] },
    { code: "GH", name: "Ghana", currency: "GHS", tax_identifiers: [{ field: "TIN", label: "TIN", required: true }], tax_rates: [] as { name: string; rate_bps: number }[], payout_rails: ["mtn_momo", "bank", "usdc"] },
    { code: "ZA", name: "South Africa", currency: "ZAR", tax_identifiers: [{ field: "VAT_NUMBER", label: "VAT number", required: false }], tax_rates: [] as { name: string; rate_bps: number }[], payout_rails: ["bank", "usdc"] },
  ]),

  /** Permissionless on-chain release after approval. */
  releaseMilestone: async (id: string) => api.demoSettle(id),
  refundMilestone: async (id: string) => {
    const hit = findMilestone(id);
    if (!hit) throw new ApiError("NOT_FOUND", "Milestone not found.");
    if (isDemoActive()) {
      const r = await demoAction({ action: "refund", milestoneId: bytesToHex(hit.milestone.milestoneId) });
      patchMilestone(id, { refundTx: r.tx });
      return { tx: r.tx, explorer: r.explorer };
    }
    const { session, wallet } = requireWallet();
    const sig = await onchainRefund(session.program, wallet.publicKey, new PublicKey(hit.contract.client), hit.milestone.milestoneId);
    patchMilestone(id, { refundTx: sig });
    return { tx: sig, explorer: explorerTx(sig, session.cfg.cluster, session.cfg.rpcUrl) };
  },
  explorerFor: (sig: string) => {
    const cfg = getConfig();
    return explorerTx(sig, cfg.cluster, cfg.rpcUrl);
  },
  accountExplorer: (addr: string) => {
    const cfg = getConfig();
    return explorerAccount(addr, cfg.cluster, cfg.rpcUrl);
  },

  contractShareLink: async (id: string) => {
    const hit = findMilestone(id);
    if (!hit) throw new ApiError("NOT_FOUND", "Milestone not found.");
    return contractShareUrl(hit.contract);
  },
  payActionLinks: (id: string) => {
    const hit = findMilestone(id);
    if (!hit) throw new ApiError("NOT_FOUND", "Milestone not found.");
    const origin = appPublicOrigin();
    const actionUrl = buildPayActionUrl(origin, {
      milestoneId: hit.milestone.milestoneId,
      amountUsd: hit.milestone.amountUsd,
      provider: hit.contract.provider,
      arbiter: hit.contract.arbiter,
      timeoutUnix: hit.milestone.timeout,
      title: hit.milestone.title,
      client: hit.contract.client,
    });
    return {
      actionUrl,
      blinkUrl: dialToUrl(actionUrl),
      pageUrl: `${origin}/pay/${hit.milestone.invoiceId}`,
    };
  },

  quoteCashOut: async (usdc: number): Promise<CashOutQuote> => {
    try {
      const res = await fetch(`/api/offramp/quote?usdc=${encodeURIComponent(String(usdc))}`);
      if (res.ok) return (await res.json()) as CashOutQuote;
    } catch {
      // fall through to the client fetch (may hit CORS)
    }
    return activeOffRampProvider().quote(usdc);
  },

  listPayouts: () => activeOffRampProvider().list(),

  cashOut: async (input: { usdc: number; bankCode: string; accountNumber: string; milestoneId?: string; quote?: CashOutQuote }) => {
    if (!(input.usdc > 0)) throw new ApiError("AMOUNT", "Enter a USDC amount greater than zero.");
    if (!isNuban(input.accountNumber)) throw new ApiError("ACCOUNT", "Enter a 10-digit Nigerian account number.");
    const bank = findBank(input.bankCode);
    if (!bank) throw new ApiError("BANK", "Choose a bank from the list.");
    const quote = input.quote ?? await api.quoteCashOut(input.usdc);
    const settlementRaw = envSettlement();
    if (isDemoActive()) {
      const { program } = readSession();
      let settlement: PublicKey;
      if (settlementRaw && isPubkey(settlementRaw)) settlement = new PublicKey(settlementRaw);
      else settlement = (await fetchConfig(program)).feeRecipient;
      const provider = activeOffRampProvider();
      const payout = provider.createPayout({
        quote,
        bank: { bankCode: bank.code, bankName: bank.name, accountNumber: input.accountNumber.trim() },
        settlement: settlement.toBase58(),
        memo: "tethran:payout:{id}",
        ...(input.milestoneId ? { milestoneId: input.milestoneId } : {}),
      });
      try {
        const r = await demoAction({
          action: "cashout",
          role: "provider",
          amountUsd: input.usdc,
          settlement: settlement.toBase58(),
          memo: payout.memo,
        });
        return provider.markPaid(payout.id, r.tx, r.explorer);
      } catch (e) {
        provider.markFailed(payout.id, (e as Error).message);
        throw e;
      }
    }
    const { session, wallet } = requireWallet();
    const bal = await tokenBalance(session.connection, session.mint, wallet.publicKey);
    if (bal < usdToBase(input.usdc)) throw new ApiError("INSUFFICIENT", "Not enough test USDC in the connected wallet.");
    let settlement: PublicKey;
    if (settlementRaw && isPubkey(settlementRaw)) settlement = new PublicKey(settlementRaw);
    else {
      const onchain = await fetchConfig(session.program);
      settlement = onchain.feeRecipient;
    }
    const provider = activeOffRampProvider();
    const payout = provider.createPayout({
      quote,
      bank: { bankCode: bank.code, bankName: bank.name, accountNumber: input.accountNumber.trim() },
      settlement: settlement.toBase58(),
      memo: "tethran:payout:{id}",
      ...(input.milestoneId ? { milestoneId: input.milestoneId } : {}),
    });
    try {
      const tx = await buildTransferWithMemo(
        session.connection,
        wallet.publicKey,
        session.mint,
        settlement,
        usdToBase(input.usdc),
        payout.memo,
      );
      const signed = await wallet.signTransaction(tx);
      const sig = await sendSigned(session.connection, signed);
      const explorer = explorerTx(sig, session.cfg.cluster, session.cfg.rpcUrl);
      return provider.markPaid(payout.id, sig, explorer);
    } catch (e) {
      provider.markFailed(payout.id, (e as Error).message);
      throw e;
    }
  },
  submitDelivery: async (id: string, input: { githubUrl?: string; liveUrl?: string; notes?: string; files?: File[] }) => {
    const hit = findMilestone(id);
    if (!hit) throw new ApiError("NOT_FOUND", "Milestone not found.");
    const item: import("./types").EvidenceItem = {
      id: Date.now(),
      note: [input.githubUrl && `GitHub: ${input.githubUrl}`, input.liveUrl && `Live: ${input.liveUrl}`, input.notes].filter(Boolean).join("\n"),
      link: input.liveUrl || input.githubUrl || null,
      at: new Date().toISOString(),
      files: (input.files ?? []).map((f, i) => ({ id: i, name: f.name, size: f.size, mime: f.type, sha256: "", url: "" })),
    };
    patchMilestone(id, { evidence: [...hit.milestone.evidence, item] });
    const hex = bytesToHex(hit.milestone.milestoneId);
    const res = await fetch("/api/delivery/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        milestoneId: hex,
        title: hit.milestone.title,
        criteria: hit.milestone.criteria,
        githubUrl: input.githubUrl ?? "",
        liveUrl: input.liveUrl ?? "",
        notes: input.notes ?? "",
      }),
    });
    const verdict = (await res.json()) as {
      hash?: string; checks?: import("./types").DeliveryCheck["checks"]; agentMode?: string;
      error?: string; at?: string; confidence?: number; outcome?: string; summary?: string;
      sources?: import("./types").DeliveryCheck["sources"];
    };
    if (!res.ok) throw new ApiError("CHECK_FAILED", verdict.error ?? "Delivery check failed");
    const deliveryCheck: import("./types").DeliveryCheck = {
      checks: verdict.checks ?? [],
      agentMode: verdict.agentMode ?? null,
      error: verdict.error ?? null,
      at: verdict.at ?? new Date().toISOString(),
      ...(verdict.hash ? { hash: verdict.hash } : {}),
      ...(verdict.confidence != null ? { confidence: verdict.confidence } : {}),
      ...(verdict.outcome ? { outcome: verdict.outcome } : {}),
      ...(verdict.summary ? { summary: verdict.summary } : {}),
      ...(verdict.sources && verdict.sources.length ? { sources: verdict.sources } : {}),
    };
    patchMilestone(id, { deliveryCheck, ...(verdict.hash ? { verdictHash: verdict.hash } : {}) });
    let tx = "";
    let explorer = "";
    if (verdict.hash) {
      if (isDemoActive()) {
        const r = await demoAction({ action: "submit", milestoneId: hex, verdictHash: verdict.hash });
        tx = r.tx; explorer = r.explorer;
      } else {
        try {
          const { session, wallet } = requireWallet();
          const keys = loadDemoKeys();
          const providerPk = new PublicKey(hit.contract.provider);
          if (samePubkey(wallet.publicKey.toBase58(), hit.contract.provider)) {
            tx = await onchainSubmitDelivery(session.program, wallet.publicKey, hit.milestone.milestoneId, hexToBytes(verdict.hash));
          } else if (keys && samePubkey(keys.provider, hit.contract.provider)) {
            const role = demoKeypair("provider");
            if (!role) throw new ApiError("DEMO_SIGNER", "No provider demo key in this browser.");
            const { nodeWallet, makeProgram, makeProvider } = await import("@escrow");
            const program = makeProgram(makeProvider(session.cfg, nodeWallet(role), session.connection));
            tx = await onchainSubmitDelivery(program, role.publicKey, hit.milestone.milestoneId, hexToBytes(verdict.hash), [role]);
          } else {
            throw new ApiError("NOT_THE_PROVIDER", "Connect the freelancer wallet (or use Demo Mode) to record the delivery on-chain.");
          }
          explorer = explorerTx(tx, session.cfg.cluster, session.cfg.rpcUrl);
        } catch (e) {
          if (e instanceof ApiError) throw e;
          throw e;
        }
      }
      if (tx) patchMilestone(id, { submitTx: tx });
    }
    return { verdict: deliveryCheck, tx, explorer };
  },

  requestAiArbiter: async (id: string) => {
    const hit = findMilestone(id);
    if (!hit) throw new ApiError("NOT_FOUND", "Milestone not found.");
    const reason = (hit.milestone.disputeReason ?? "").trim();
    const res = await fetch("/api/delivery/arbitrate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        milestoneId: bytesToHex(hit.milestone.milestoneId),
        ...(reason ? { reason } : {}),
      }),
    });
    const json = (await res.json()) as {
      error?: string; tx?: string; releaseToProvider?: boolean; confidence?: number;
      outcome?: string; summary?: string; reason?: string;
    };
    if (!res.ok) {
      throw new ApiError(
        isAlreadyVoted(json.error) ? "ALREADY_VOTED" : "AI_ARBITER",
        friendlyOnchainMessage(json.error ?? "AI arbiter declined to vote"),
        res.status,
      );
    }
    const summary = json.summary || hit.milestone.deliveryCheck?.summary || "";
    const aiArbiter = {
      releaseToProvider: Boolean(json.releaseToProvider),
      ...(json.confidence != null ? { confidence: json.confidence } : {}),
      ...(json.outcome ? { outcome: json.outcome } : {}),
      ...(summary ? { summary } : {}),
      ...(json.tx ? { tx: json.tx } : {}),
    };
    patchMilestone(id, { aiArbiter });
    return { ...json, aiArbiter };
  },

  fetchAiArbiter: async () => {
    const res = await fetch("/api/arbiter");
    return res.json() as Promise<{ configured: boolean; publicKey: string | null; minConfidence: number }>;
  },

  getVerdict: async (milestoneOrHash: string) => {
    const q = milestoneOrHash.length === 64 && /^[0-9a-fA-F]+$/.test(milestoneOrHash)
      ? `hash=${milestoneOrHash}`
      : `milestone=${encodeURIComponent(milestoneOrHash)}`;
    const res = await fetch(`/api/delivery/verdict?${q}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new ApiError("VERDICT", "Could not load the verdict");
    return res.json();
  },

  getReputation: async (wallet: string) => {
    if (!isPubkey(wallet)) throw new ApiError("ADDRESS", "Not a valid Solana address");
    const { program, cfg } = readSession();
    const recs = await fetchReceiptsByProvider(program, new PublicKey(wallet));
    const receipts = recs.map((r) => {
      const acc = r.account;
      const amount = baseToUsd(acc.amount.toString());
      const fee = baseToUsd(acc.fee.toString());
      const minted = typeof acc.mintedAt?.toNumber === "function" ? acc.mintedAt.toNumber() : 0;
      const hash = acc.verdictHash ? bytesToHex(acc.verdictHash) : "";
      const hex = bytesToHex(acc.milestoneId);
      return {
        id: hex,
        milestoneId: hex,
        milestoneTitle: receiptTitle(hex) ?? "Completed job",
        amount,
        date: minted ? new Date(minted * 1000).toISOString().slice(0, 10) : "",
        tokenId: invoiceNumber(hex),
        contentHash: hash,
        txHash: "",
        network: cfg.cluster,
        holder: acc.holder.toBase58(),
        platformFee: fee,
        net: Number((amount - fee).toFixed(2)),
        ...(acc.client ? { client: acc.client.toBase58() } : {}),
        provider: acc.holder.toBase58(),
        ...(hash && hash !== "0".repeat(64) ? { verdictHash: hash } : {}),
        ...(minted ? { timestamp: new Date(minted * 1000).toISOString() } : {}),
        ...(acc.disputed != null ? { disputed: acc.disputed } : {}),
        ...(acc.onTime != null ? { onTime: acc.onTime } : {}),
        milestoneHex: hex,
      };
    });
    const stats = {
      jobs: receipts.length,
      earned: receipts.reduce((n, r) => n + (r.net ?? 0), 0),
      disputes: receipts.filter((r) => r.disputed).length,
      onTime: receipts.filter((r) => r.onTime).length,
    };
    return { wallet, ...stats, badge: badgeScore(stats), receipts };
  },

  listListings: async (category?: string) => {
    const q = category && category !== "All" ? `?category=${encodeURIComponent(category)}` : "";
    const res = await fetch(`/api/market/listings${q}`);
    const json = (await res.json()) as { listings?: unknown; error?: string; store?: string };
    if (!res.ok) throw new ApiError("MARKET", json.error ?? "Could not load listings");
    return json;
  },

  createListing: async (input: { category: string; title: string; description: string; priceNgn: number; portfolioUrl: string; wallet: string }) => {
    const res = await fetch("/api/market/listings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const json = await res.json() as { error?: string };
    if (!res.ok) throw new ApiError("MARKET", json.error ?? "Could not create listing");
    return json;
  },

  listMessages: async (milestoneId: string) => {
    const res = await fetch(`/api/messages?milestone=${encodeURIComponent(milestoneId)}`);
    const json = (await res.json()) as { messages?: { id: string; milestoneId: string; fromWallet: string; body: string; createdAt: string }[]; error?: string };
    if (!res.ok) throw new ApiError("MESSAGES", json.error ?? "Could not load messages");
    return json.messages ?? [];
  },

  postMessage: async (input: { milestoneId: string; fromWallet: string; body: string }) => {
    const res = await fetch("/api/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const json = await res.json() as { error?: string };
    if (!res.ok) throw new ApiError("MESSAGES", json.error ?? "Could not send");
    return json;
  },

  startDemo: async () => {
    const { fetchDemoStatus } = await import("@/solana/demo");
    const status = await fetchDemoStatus();
    if (!status.enabled || !status.identities) {
      throw new ApiError("DEMO", status.note ?? "Demo mode is not configured. Run npm run demo:init on localnet.");
    }
    enterDemo(status.identities, "client");
    const { setRole } = await import("@/lib/role");
    setRole("client");
    const id = newId("ct");
    const mid = newId("ms");
    const invoiceId = newId("inv");
    const contract: StoredContract = {
      id,
      title: "Demo: library documentation",
      providerName: "Demo Freelancer",
      clientName: "Demo Client",
      clientEmail: "demo@tethran.local",
      client: status.identities.client,
      provider: status.identities.provider,
      arbiter: status.identities.arbiter,
      country: "NG",
      createdAt: new Date().toISOString(),
      milestones: [{
        id: mid,
        milestoneId: randomMilestoneId(),
        title: "Library documentation",
        amountUsd: 100,
        criteria: "A public GitHub repository is shared; The README describes the project and how to install or use it; A live documentation or project website is reachable and refers to the same project",
        dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        invoiceId,
        evidence: [],
        timeout: Math.floor(Date.now() / 1000) + 7 * 24 * 3600,
      }],
    };
    upsertContract(contract);
    return { contractId: id, invoiceId, milestoneId: mid, identities: status.identities, balances: status.balances };
  },

};

async function vote(milestoneId: string, releaseToProvider: boolean, via: Via, as: "client" | "arbiter" | "provider") {
  try {
  const hit = findMilestone(milestoneId);
  if (!hit) throw new ApiError("NOT_FOUND", "Milestone not found.");
  if (isDemoActive()) {
    const r = await demoAction({
      action: "vote",
      role: as === "provider" ? "provider" : as === "arbiter" ? "arbiter" : "client",
      milestoneId: bytesToHex(hit.milestone.milestoneId),
      releaseToProvider,
    });
    const { program, cfg } = readSession();
    const acc = await fetchMilestone(program, hit.milestone.milestoneId);
    const st = chainStatus(acc?.state ?? null, acc?.deliveredAt ?? null);
    const decided = st === "Approved" || st === "Refunded" || st === "Paid out";
    const outcome = st === "Refunded" ? "refund" : decided ? "release" : "";
    return { tx: r.tx, explorer: r.explorer, decided, outcome };
  }
  const { session, wallet } = requireWallet();
  let sig: string;
  if (via === "demo") {
    const role = as === "client" ? null : demoKeypair(as);
    if (!role) throw new ApiError("DEMO_SIGNER", "No demo key for this role in this browser.");
    const { nodeWallet, makeProgram, makeProvider } = await import("@escrow");
    const program = makeProgram(makeProvider(session.cfg, nodeWallet(role), session.connection));
    sig = await castDecision(program, role.publicKey, new PublicKey(hit.contract.client), hit.milestone.milestoneId, releaseToProvider, [role]);
  } else {
    sig = await castDecision(session.program, wallet.publicKey, new PublicKey(hit.contract.client), hit.milestone.milestoneId, releaseToProvider);
  }
  const acc = await fetchMilestone(session.program, hit.milestone.milestoneId);
  const st = chainStatus(acc?.state ?? null);
  const decided = st === "Approved" || st === "Refunded" || st === "Paid out";
  const outcome = st === "Refunded" ? "refund" : decided ? "release" : "";
  return { tx: sig, explorer: explorerTx(sig, session.cfg.cluster, session.cfg.rpcUrl), decided, outcome };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const raw = e instanceof Error ? e.message : String(e);
    throw new ApiError(isAlreadyVoted(raw) ? "ALREADY_VOTED" : "VOTE", friendlyOnchainMessage(raw));
  }
}

function networkLabel(cluster: string): string {
  return cluster === "devnet" ? "Solana devnet" : cluster === "localnet" ? "Local Solana validator" : `Solana ${cluster}`;
}

type ChainReceipt = {
  holder: PublicKey;
  amount: { toString(): string };
  fee: { toString(): string };
  mintedAt: { toNumber?: () => number };
  verdictHash?: number[] | Uint8Array;
  client?: PublicKey;
  disputed?: boolean;
  onTime?: boolean;
};

function receiptFrom(c: StoredContract, m: StoredMilestone, rec: ChainReceipt, cluster: string, releaseTx?: string): Receipt {
  const minted = rec.mintedAt && typeof rec.mintedAt.toNumber === "function" ? rec.mintedAt.toNumber() : 0;
  const amount = baseToUsd(rec.amount.toString());
  const fee = baseToUsd(rec.fee.toString());
  const hash = rec.verdictHash ? bytesToHex(rec.verdictHash) : "";
  const zero = "0".repeat(64);
  return {
    id: m.id,
    milestoneId: m.id,
    milestoneTitle: m.title,
    amount,
    date: minted ? new Date(minted * 1000).toISOString().slice(0, 10) : c.createdAt.slice(0, 10),
    tokenId: invoiceNumber(bytesToHex(m.milestoneId)),
    contentHash: hash && hash != zero ? hash : m.id,
    txHash: releaseTx ?? m.releaseTx ?? "",
    network: networkLabel(cluster),
    holder: rec.holder.toBase58(),
    platformFee: fee,
    net: Number((amount - fee).toFixed(2)),
    ...( (rec.client?.toBase58() ?? c.client) ? { client: rec.client?.toBase58() ?? c.client } : {}),
    provider: rec.holder.toBase58(),
    ...(hash && hash !== zero ? { verdictHash: hash } : {}),
    ...(minted ? { timestamp: new Date(minted * 1000).toISOString() } : {}),
    ...(rec.disputed != null ? { disputed: rec.disputed } : {}),
    ...(rec.onTime != null ? { onTime: rec.onTime } : {}),
    milestoneHex: bytesToHex(m.milestoneId),
  };
}

function receiptFromChain(hex: string, rec: ChainReceipt, ms: { client?: PublicKey } | null, cluster: string): Receipt {
  const minted = rec.mintedAt && typeof rec.mintedAt.toNumber === "function" ? rec.mintedAt.toNumber() : 0;
  const amount = baseToUsd(rec.amount.toString());
  const fee = baseToUsd(rec.fee.toString());
  const hash = rec.verdictHash ? bytesToHex(rec.verdictHash) : "";
  const zero = "0".repeat(64);
  const client = rec.client?.toBase58() ?? ms?.client?.toBase58();
  return {
    id: hex,
    milestoneId: hex,
    milestoneTitle: "On-chain milestone",
    amount,
    date: minted ? new Date(minted * 1000).toISOString().slice(0, 10) : "",
    tokenId: invoiceNumber(hex),
    contentHash: hash && hash != zero ? hash : hex,
    txHash: "",
    network: networkLabel(cluster),
    holder: rec.holder.toBase58(),
    platformFee: fee,
    net: Number((amount - fee).toFixed(2)),
    ...(client ? { client } : {}),
    provider: rec.holder.toBase58(),
    ...(hash && hash !== zero ? { verdictHash: hash } : {}),
    ...(minted ? { timestamp: new Date(minted * 1000).toISOString() } : {}),
    ...(rec.disputed != null ? { disputed: rec.disputed } : {}),
    ...(rec.onTime != null ? { onTime: rec.onTime } : {}),
    milestoneHex: hex,
  };
}
