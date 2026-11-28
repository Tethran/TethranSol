import titles from "./receipt-titles.json";

/** Optional display titles for seeded public-demo receipts (milestone hex → title). */
export function receiptTitle(milestoneHex: string): string | undefined {
  const key = milestoneHex.toLowerCase();
  const map = titles as Record<string, string>;
  return map[key] ?? map[milestoneHex];
}
