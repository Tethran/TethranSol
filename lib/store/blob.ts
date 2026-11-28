import { get, put } from "@vercel/blob";
import type { StoreAdapter, StoredVerdict } from "./types";

// Durable verdict storage on a private Vercel Blob store. The serverless `/tmp` JSON store is per
// instance, so a verdict written during the freelancer's request could be missing for the client's.
// Server-only: BLOB_READ_WRITE_TOKEN (or Vercel OIDC + BLOB_STORE_ID) is never exposed to the browser.

const HEX64 = /^[0-9a-f]{64}$/;

export function blobConfigured(): boolean {
  return Boolean((process.env["BLOB_READ_WRITE_TOKEN"] ?? "").trim() || (process.env["BLOB_STORE_ID"] ?? "").trim());
}

const byMilestone = (id: string) => `verdicts/milestone/${id}.json`;
const byHash = (h: string) => `verdicts/hash/${h}.json`;

async function readDoc(pathname: string): Promise<StoredVerdict | null> {
  try {
    const res = await get(pathname, { access: "private", useCache: false });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const doc = JSON.parse(await new Response(res.stream).text()) as StoredVerdict;
    return doc && typeof doc.milestoneId === "string" && typeof doc.hash === "string" ? doc : null;
  } catch {
    return null;
  }
}

async function writeDoc(pathname: string, v: StoredVerdict): Promise<void> {
  await put(pathname, JSON.stringify(v), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
}

/** Wraps a base store: verdicts go to Blob (durable across serverless instances); everything else is unchanged. */
export function withBlobVerdicts(base: StoreAdapter): StoreAdapter {
  return {
    ...base,
    async putVerdict(v) {
      const id = v.milestoneId.toLowerCase();
      const hash = v.hash.toLowerCase();
      if (!HEX64.test(id) || !HEX64.test(hash)) return base.putVerdict(v);
      const row = { ...v, milestoneId: id, hash };
      await Promise.all([writeDoc(byMilestone(id), row), writeDoc(byHash(hash), row)]);
      await base.putVerdict(row).catch(() => undefined);
      return row;
    },
    async getVerdict(milestoneId) {
      const id = milestoneId.toLowerCase();
      if (!HEX64.test(id)) return base.getVerdict(milestoneId);
      return (await readDoc(byMilestone(id))) ?? base.getVerdict(id);
    },
    async getVerdictByHash(hash) {
      const h = hash.toLowerCase();
      if (!HEX64.test(h)) return base.getVerdictByHash(hash);
      return (await readDoc(byHash(h))) ?? base.getVerdictByHash(h);
    },
  };
}
