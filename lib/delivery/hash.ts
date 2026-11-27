import { createHash } from "node:crypto";

export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(",")}}`;
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function sha256Bytes(input: string): number[] {
  return Array.from(createHash("sha256").update(input, "utf8").digest());
}

export function bytesToHex(bytes: number[] | Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function hexToBytes(hex: string): number[] {
  const h = hex.trim().toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{64}$/.test(h)) throw new Error("Expected a 32-byte hex hash");
  const out: number[] = [];
  for (let i = 0; i < 64; i += 2) out.push(parseInt(h.slice(i, i + 2), 16));
  return out;
}

/** Fields that go into the on-chain verdict hash (stable, no timestamps or source bodies). */
export function hashableVerdict(v: {
  milestoneId: string;
  criteria: string;
  githubUrl: string;
  liveUrl: string;
  notes: string;
  checks: { criterion: string; status: string; reason: string }[];
  outcome: string;
  confidence: number;
  summary: string;
  agentMode: string;
}): string {
  return sha256Hex(
    canonicalStringify({
      milestoneId: v.milestoneId,
      criteria: v.criteria,
      githubUrl: v.githubUrl,
      liveUrl: v.liveUrl,
      notes: v.notes,
      checks: v.checks,
      outcome: v.outcome,
      confidence: v.confidence,
      summary: v.summary,
      agentMode: v.agentMode,
    }),
  );
}
