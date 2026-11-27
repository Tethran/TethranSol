export interface ReputationStats {
  jobs: number;
  earned: number;
  disputes: number;
  onTime: number;
}

export interface ReputationBadge {
  score: number;
  label: "Proven" | "Reliable" | "Rising" | "New";
  jobs: number;
  earned: number;
  disputes: number;
  onTime: number;
  onTimeRate: number;
}

/** 0–100 badge from on-chain receipts. Lean and explainable for the demo. */
export function badgeScore(stats: ReputationStats): ReputationBadge {
  const jobs = Math.max(0, stats.jobs);
  const onTimeRate = jobs === 0 ? 0 : stats.onTime / jobs;
  const raw =
    Math.min(40, jobs * 8) +
    onTimeRate * 30 +
    Math.max(0, 20 - stats.disputes * 8) +
    Math.min(10, Math.log10(1 + Math.max(0, stats.earned)) * 4);
  const score = Math.max(0, Math.min(100, Math.round(raw)));
  const label: ReputationBadge["label"] =
    score >= 80 ? "Proven" : score >= 55 ? "Reliable" : score >= 30 ? "Rising" : "New";
  return { score, label, jobs, earned: stats.earned, disputes: stats.disputes, onTime: stats.onTime, onTimeRate };
}
