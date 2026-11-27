import { loadRootEnv } from "./load-env";
import { jsonStore } from "./json";
import { supabaseConfigured, supabaseStore } from "./supabase";
import { DEMO_LISTINGS } from "./seed";
import type { StoreAdapter } from "./types";

export * from "./types";
export { DEMO_LISTINGS } from "./seed";
export { loadRootEnv } from "./load-env";
export { readJson, jsonOk, jsonError } from "./http";
export { badgeScore, type ReputationStats, type ReputationBadge } from "./reputation";
export { supabaseConfigured } from "./supabase";

export function activeStore() {
  loadRootEnv();
  return activeStoreInner();
}

function activeStoreInner(): StoreAdapter {
  if (supabaseConfigured()) return supabaseStore();
  return jsonStore();
}

let seeded = false;
export async function readyStore(): Promise<StoreAdapter> {
  const store = activeStore();
  if (!seeded) {
    try {
      await store.seedIfEmpty(DEMO_LISTINGS);
    } catch (e) {
      if (store.kind === "supabase") {
        console.warn("[tethran-store] Supabase seed failed, check the listings table exists:", (e as Error).message);
      } else {
        throw e;
      }
    }
    seeded = true;
  }
  return store;
}
