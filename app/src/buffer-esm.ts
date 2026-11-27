// Named ESM exports around the generated CJS-to-ESM buffer bundle.
// Generated at Vite startup; no types.
// @ts-expect-error generated bundle
import bundled from "./buffer-bundled.js";

type Buf = typeof globalThis.Buffer;
const mod = bundled as unknown as { Buffer?: Buf } & Buf;
export const Buffer: Buf = (mod.Buffer ?? mod) as Buf;
if (typeof globalThis.Buffer === "undefined") {
  (globalThis as typeof globalThis & { Buffer: Buf }).Buffer = Buffer;
}
export default { Buffer };
