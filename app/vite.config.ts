import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { buildSync } from "esbuild";
import { defineConfig, type Plugin } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const WALLET_SSR = [
  "@solana/wallet-adapter-base",
  "@solana/wallet-adapter-react",
  "@solana/wallet-adapter-react-ui",
  "@solana/wallet-adapter-phantom",
  "@solana/wallet-adapter-solflare",
];

const bufferEsm = path.resolve(rootDir, "src/buffer-esm.ts");
const bufferBundled = path.resolve(rootDir, "src/buffer-bundled.js");

function ensureBufferBundle(): void {
  buildSync({
    entryPoints: [path.resolve(rootDir, "node_modules/buffer/index.js")],
    bundle: true,
    format: "esm",
    platform: "browser",
    outfile: bufferBundled,
    logLevel: "silent",
  });
}

ensureBufferBundle();

/** Solana packages use the Node Buffer global. Provide it on the client only (SSR keeps Node's builtin). */
function clientBufferShim(): Plugin {
  return {
    name: "client-buffer-shim",
    enforce: "pre",
    resolveId(id, _importer, options) {
      if (id === "buffer" && !options?.ssr) return bufferEsm;
      return undefined;
    },
    transform(code, id, options) {
      if (options?.ssr) return undefined;
      if (!id.includes("node_modules") && !id.includes(`${path.sep}lib${path.sep}escrow${path.sep}`)) return undefined;
      if (id.includes(`${path.sep}buffer${path.sep}`) || id.includes(`${path.sep}safe-buffer${path.sep}`) || id.endsWith(`${path.sep}buffer/index.js`) || id.endsWith(`${path.sep}buffer-esm.ts`)) return undefined;
      if (!/\bBuffer\b/.test(code)) return undefined;
      if (/import\s*\{[^}]*\bBuffer\b[^}]*\}\s*from\s*["']buffer["']/.test(code)) return undefined;
      if (/\b(?:var|let|const|function|class)\s+Buffer\b/.test(code)) return undefined;
      return { code: `import { Buffer } from "buffer";\n${code}`, map: null };
    },
  };
}

export default defineConfig(({ command }) => ({
  // Read VITE_* settings from the repo-root .env; Vite exposes only VITE_* names.
  envDir: "..",
  resolve: {
    alias: {
      "@escrow": path.resolve(rootDir, "../lib/escrow/index.ts"),
      "@actions": path.resolve(rootDir, "../lib/actions/index.ts"),
      "@offramp": path.resolve(rootDir, "../lib/offramp/index.ts"),
      "@delivery": path.resolve(rootDir, "../lib/delivery/index.ts"),
      "@store": path.resolve(rootDir, "../lib/store/index.ts"),
      "@market": path.resolve(rootDir, "../lib/store/public.ts"),
      "@demo": path.resolve(rootDir, "../lib/demo/index.ts"),
    },
  },
  ssr: { external: WALLET_SSR },
  optimizeDeps: { include: ["buffer"] },
  server: { port: 3000, strictPort: true, host: "localhost", watch: { ignored: ["**/e2e-artifacts/**"] } },
  preview: { port: 3000, strictPort: true, host: "localhost" },
  plugins: [
    clientBufferShim(),
    tsConfigPaths(),
    tanstackStart({ router: { codeSplittingOptions: { defaultBehavior: [] } } }),
    ...(command === "build" ? [nitro({ preset: process.env["VERCEL"] ? "vercel" : "node-server", rollupConfig: { external: [/^@solana\/wallet-adapter/, /^@reown\//, /^@coinbase\//, /^@walletconnect\//, /^@x402\//] } } as never)] : []),
    viteReact(),
    tailwindcss(),
  ],
}));
