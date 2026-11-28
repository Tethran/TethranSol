/** Map raw Anchor / program errors to a short message the UI can show. */
export function friendlyOnchainMessage(raw: string | undefined | null): string {
  const msg = String(raw ?? "").trim();
  if (/AlreadyVoted/i.test(msg)) return "This party has already voted on this dispute.";
  return msg || "The transaction failed.";
}

export function isAlreadyVoted(raw: string | undefined | null): boolean {
  return /AlreadyVoted/i.test(String(raw ?? ""));
}
