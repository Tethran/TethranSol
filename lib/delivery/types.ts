export type CriterionStatus = "met" | "unmet" | "unclear";
export type VerdictOutcome = "pass" | "fail" | "unclear" | "unavailable";

export interface CriterionScore {
  criterion: string;
  status: CriterionStatus;
  reason: string;
}

export interface DeliveryInput {
  milestoneId: string;
  title?: string;
  criteria: string;
  githubUrl?: string;
  liveUrl?: string;
  notes?: string;
}

export interface FetchedSource {
  kind: "github-pr" | "github-repo" | "live";
  url: string;
  title: string;
  text: string;
  error?: string;
  /** How the text was obtained. */
  fetchedVia?: "firecrawl" | "http" | "github-api";
  /** Short note when Firecrawl change-tracking reports a diff. */
  changeSummary?: string;
}

export type PublicSource = {
  kind: string;
  url: string;
  title: string;
  error?: string;
  fetchedVia?: FetchedSource["fetchedVia"];
  changeSummary?: string;
};

export interface DeliveryVerdict {
  milestoneId: string;
  title: string;
  criteria: string;
  githubUrl: string;
  liveUrl: string;
  notes: string;
  sources: PublicSource[];
  checks: CriterionScore[];
  outcome: VerdictOutcome;
  confidence: number;
  summary: string;
  /** "live" when an LLM scored; "unavailable" when no key; "fallback" otherwise. */
  agentMode: "live" | "unavailable" | "fallback";
  provider: string | null;
  model: string | null;
  error: string | null;
  at: string;
  hash: string;
}

export function parseCriteria(text: string): string[] {
  return text
    .split(/[\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);
}
