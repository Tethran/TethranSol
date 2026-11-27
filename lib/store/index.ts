import { loadRootEnv } from "./load-env";
import { jsonStore } from "./json";
import { DEMO_LISTINGS } from "./seed";
import type { StoreAdapter } from "./types";

export * from "./types";
export { DEMO_LISTINGS } from "./seed";
export { loadRootEnv } from "./load-env";
export { readJson, jsonOk, jsonError } from "./http";
export { badgeScore, type ReputationStats, type ReputationBadge } from "./reputation";

export function activeStore() {
  loadRootEnv();
  return jsonStore();
}

let seeded = false;
export async function readyStore(): Promise<StoreAdapter> {
  const store = activeStore();
  if (!seeded) {
    await store.seedIfEmpty(DEMO_LISTINGS);
    seeded = true;
  }
  return store;
}
