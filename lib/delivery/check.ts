import { fetchGithub } from "./github";
import { hashableVerdict } from "./hash";
import { completeJson, llmAvailable } from "./llm";
import { fetchLive } from "./scrape";
import { parseCriteria, type CriterionScore, type DeliveryInput, type DeliveryVerdict, type FetchedSource, type VerdictOutcome } from "./types";

const SYSTEM = `You are scoring a freelance delivery against acceptance criteria for Tethran, a Solana milestone escrow.
Return ONLY a JSON object with this shape:
{"checks":[{"criterion":"string","status":"met"|"unmet"|"unclear","reason":"short reason"}],"outcome":"pass"|"fail"|"unclear","confidence":0.0-1.0,"summary":"one short paragraph"}
Rules:
- Score every criterion you are given, in the same order, using its exact wording.
- "met" if the fetched delivery clearly satisfies it. "unmet" if it clearly does not. "unclear" if evidence is missing or weak.
- outcome is "pass" only if every criterion is met; "fail" if any is unmet; otherwise "unclear".
- confidence is how sure you are (0 to 1). If sources failed to load, keep confidence low.
- Do not invent files or pages you did not see. Treat delivery notes as claims, not proof.`;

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
    sources: sources.map((s) => ({ kind: s.kind, url: s.url, title: s.title, ...(s.error ? { error: s.error } : {}) })),
    provider: null,
    model: null,
    error,
    at: new Date().toISOString(),
    hash: hashableVerdict(base),
  };
}

function parseModelJson(text: string): {
  checks: CriterionScore[];
  outcome: VerdictOutcome;
  confidence: number;
  summary: string;
} {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const json = JSON.parse(cleaned) as {
    checks?: { criterion?: string; status?: string; reason?: string }[];
    outcome?: string;
    confidence?: number;
    summary?: string;
  };
  const checks: CriterionScore[] = (json.checks ?? []).map((c) => {
    const status = c.status === "met" || c.status === "unmet" || c.status === "unclear" ? c.status : "unclear";
    return { criterion: String(c.criterion ?? ""), status, reason: String(c.reason ?? "") };
  });
  const outcome: VerdictOutcome =
    json.outcome === "pass" || json.outcome === "fail" || json.outcome === "unclear" ? json.outcome : "unclear";
  const confidence = Math.min(1, Math.max(0, Number(json.confidence) || 0));
  return { checks, outcome, confidence, summary: String(json.summary ?? "") };
}

export async function runDeliveryCheck(input: DeliveryInput): Promise<DeliveryVerdict> {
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
      return `SOURCE ${s.kind} (${s.url}) ${s.title}\n${s.text}`;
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
    const llm = await completeJson(SYSTEM, user);
    const parsed = parseModelJson(llm.text);
    // Keep the original criteria wording and count.
    const checks: CriterionScore[] =
      criteria.length > 0
        ? criteria.map((criterion, i) => {
            const hit = parsed.checks[i];
            return {
              criterion,
              status: hit?.status ?? "unclear",
              reason: hit?.reason || "The model did not score this criterion.",
            };
          })
        : parsed.checks;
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
      sources: sources.map((s) => ({ kind: s.kind, url: s.url, title: s.title, ...(s.error ? { error: s.error } : {}) })),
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
