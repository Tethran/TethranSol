import { pollarProvider } from "./pollar";
import { sandboxNgnProvider } from "./sandbox";
import type { OffRampProvider } from "./types";

export * from "./types";
export * from "./banks";
export * from "./rates";
export { sandboxNgnProvider } from "./sandbox";
export { pollarProvider } from "./pollar";

/** The demo always uses the sandbox for naira. Pollar NGN is not available; the SDK wallet lives in the app. */
export function activeOffRampProvider(_env: Record<string, string | undefined> = {}): OffRampProvider {
  return sandboxNgnProvider;
}

export const OFFRAMP_PROVIDERS = { sandbox: sandboxNgnProvider, pollar: pollarProvider };
