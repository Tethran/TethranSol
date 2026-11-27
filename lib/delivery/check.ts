import { fetchGithub } from "./github";
import { hashableVerdict } from "./hash";
import { completeJson, llmAvailable } from "./llm";
import { fetchLive } from "./scrape";
import { parseCriteria, type CriterionScore, type DeliveryInput, type DeliveryVerdict, type FetchedSource, type PublicSource, type VerdictOutcome } from "./types";
import { loadRootEnv } from "../store/load-env";

const SYSTEM = `You are scoring a freelance delivery against acceptance criteria for Tethran, a Solana milestone escrow.
Return ONLY a JSON object with this shape:
{"checks":[{"criterion":"string","status":"met"|"unmet"|"unclear","reason":"short reason"}],"outcome":"pass"|"fail"|"unclear","confidence":0.0-1.0,"summary":"one short paragraph"}
Rules:
- Score every criterion you are given, in the same order, using its exact wording. The checks array MUST have exactly one object per criterion (same length as the list). Never omit a criterion.
- "met" if the fetched delivery clearly satisfies it. "unmet" if it clearly does not. "unclear" if evidence is missing or weak.
- outcome is "pass" only if every criterion is met; "fail" if any is unmet; otherwise "unclear".
- confidence is how sure you are (0 to 1). If any required source failed to load, keep confidence below 0.5.
- Do not invent files or pages you did not see. Treat freelancer notes as claims, not proof.
- Each reason must be one or two crisp sentences and must cite concrete evidence: a README heading, file name, short quote, or live-page text. Do not restate the criterion. Do not use filler such as "it seems", "overall", or "looks good".`;


function publicSource(s: FetchedSource): PublicSource {
  return {
    kind: s.kind,
    url: s.url,
    title: s.title,
    ...(s.error ? { error: s.error } : {}),
    ...(s.fetchedVia ? { fetchedVia: s.fetchedVia } : {}),
    ...(s.changeSummary ? { changeSummary: s.changeSummary } : {}),
  };
}

function unavailable(input: DeliveryInput, sources: FetchedSource[], error: string): DeliveryVerdict {
  const checks: CriterionScore[] = parseCriteria(input.criteria).map((criterion) => ({
    criterion,
    status: "unclear",
    reason: "AI unavailable — review this criterion yourself.",
  }));
  if (checks.length === 0) {
    checks.push({ criterion: input.criteria || "(no criteria provided)", status: "unclear", reason: "AI unavailable — review the delivery yourself." });
  }
  const base = {
    milestoneId: input.milestoneId,
    title: input.title ?? "",
    criteria: input.criteria,
    githubUrl: input.githubUrl?.trim() ?? "",
    liveUrl: input.liveUrl?.trim() ?? "",
    notes: input.notes?.trim() ?? "",
    checks,
    outcome: "unavailable" as VerdictOutcome,
    confidence: 0,
    summary: error,
    agentMode: "unavailable" as const,
  };
  return {
    ...base,
    sources: sources.map(publicSource),
    provider: null,
    model: null,
    error,
    at: new Date().toISOString(),
    hash: hashableVerdict(base),
  };
}


function clipForLlm(text: string, max = 4000): string {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max).trimEnd()}\n…[truncated]` : t;
}

function crispReason(raw: unknown): string {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.length > 280 ? `${text.slice(0, 277).trimEnd()}…` : text;
}

function extractJsonObject(text: string): string {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) return cleaned.slice(start, end + 1);
  return cleaned;
}

function parseModelJson(text: string): {
  checks: CriterionScore[];
  outcome: VerdictOutcome;
  confidence: number;
  summary: string;
} {
  const json = JSON.parse(extractJsonObject(text)) as {
    checks?: { criterion?: string; status?: string; reason?: string }[];
    outcome?: string;
    confidence?: number;
    summary?: string;
  };
  const checks: CriterionScore[] = (json.checks ?? []).map((c) => {
    const status = c.status === "met" || c.status === "unmet" || c.status === "unclear" ? c.status : "unclear";
    return { criterion: String(c.criterion ?? ""), status, reason: crispReason(c.reason) };
  });
  const outcome: VerdictOutcome =
    json.outcome === "pass" || json.outcome === "fail" || json.outcome === "unclear" ? json.outcome : "unclear";
  const confidence = Math.min(1, Math.max(0, Number(json.confidence) || 0));
  return { checks, outcome, confidence, summary: String(json.summary ?? "") };
}

function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

function alignChecks(criteria: string[], parsed: CriterionScore[]): CriterionScore[] {
  if (criteria.length === 0) return parsed;
  const used = new Set<number>();
  return criteria.map((criterion, i) => {
    let idx = parsed.findIndex((c, j) => !used.has(j) && norm(c.criterion) === norm(criterion));
    if (idx < 0 && parsed[i] && !used.has(i) && !parsed[i]!.criterion.trim()) idx = i;
    if (idx < 0 && parsed[i] && !used.has(i)) idx = i;
    if (idx >= 0) {
      used.add(idx);
      const hit = parsed[idx]!;
      return { criterion, status: hit.status, reason: crispReason(hit.reason) || "The model did not score this criterion." };
    }
    return { criterion, status: "unclear", reason: "The model did not score this criterion." };
  });
}

function incompleteScores(checks: CriterionScore[]): boolean {
  return checks.some((c) => !c.reason || c.reason === "The model did not score this criterion.");
}

export async function runDeliveryCheck(input: DeliveryInput): Promise<DeliveryVerdict> {
  loadRootEnv();
  const sources: FetchedSource[] = [];
  if (input.githubUrl?.trim()) sources.push(await fetchGithub(input.githubUrl));
  if (input.liveUrl?.trim()) sources.push(await fetchLive(input.liveUrl));

  if (!llmAvailable()) {
    return unavailable(input, sources, "AI unavailable — no GROQ_API_KEY or GEMINI_API_KEY is configured. The delivery is still recorded; review it yourself.");
  }

  const criteria = parseCriteria(input.criteria);
  const sourceBlock = sources
    .map((s) => {
      if (s.error) return `SOURCE ${s.kind} (${s.url}): ERROR ${s.error}`;
      return `SOURCE ${s.kind} (${s.url}) ${s.title}\n${clipForLlm(s.text)}`;
    })
    .join("\n\n---\n\n");
  const user = `Milestone: ${input.title ?? input.milestoneId}
Acceptance criteria:
${criteria.map((c, i) => `${i + 1}. ${c}`).join("\n") || "(none listed)"}

Freelancer notes:
${input.notes?.trim() || "(none)"}

Fetched delivery:
${sourceBlock || "(no GitHub or live URL fetched)"}`;

  try {
    let llm = await completeJson(SYSTEM, user);
    let parsed = parseModelJson(llm.text);
    let checks: CriterionScore[] = criteria.length > 0 ? alignChecks(criteria, parsed.checks) : parsed.checks;
    if (criteria.length > 0 && incompleteScores(checks)) {
      llm = await completeJson(
        SYSTEM,
        `${user}\n\nYour previous JSON omitted or left some criteria unscored. Return a complete checks array with exactly ${criteria.length} items, in the same order, each with a crisp reason.`,
      );
      parsed = parseModelJson(llm.text);
      checks = alignChecks(criteria, parsed.checks);
    }
    let outcome: VerdictOutcome = parsed.outcome;
    if (checks.some((c) => c.status === "unmet")) outcome = "fail";
    else if (checks.length > 0 && checks.every((c) => c.status === "met")) outcome = "pass";
    else if (outcome === "pass" && checks.some((c) => c.status !== "met")) outcome = "unclear";

    const base = {
      milestoneId: input.milestoneId,
      title: input.title ?? "",
      criteria: input.criteria,
      githubUrl: input.githubUrl?.trim() ?? "",
      liveUrl: input.liveUrl?.trim() ?? "",
      notes: input.notes?.trim() ?? "",
      checks,
      outcome,
      confidence: parsed.confidence,
      summary: parsed.summary,
      agentMode: "live" as const,
    };
    return {
      ...base,
      sources: sources.map(publicSource),
      provider: llm.provider,
      model: llm.model,
      error: null,
      at: new Date().toISOString(),
      hash: hashableVerdict(base),
    };
  } catch (e) {
    const fallback = unavailable(input, sources, `AI unavailable — ${(e as Error).message}`);
    return { ...fallback, agentMode: "fallback" };
  }
}
