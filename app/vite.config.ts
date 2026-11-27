import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const WALLET_SSR = [
  "@solana/wallet-adapter-base",
  "@solana/wallet-adapter-react",
  "@solana/wallet-adapter-react-ui",
  "@solana/wallet-adapter-phantom",
  "@solana/wallet-adapter-solflare",
];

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
  server: { port: 3000, strictPort: true, host: "localhost", watch: { ignored: ["**/e2e-artifacts/**"] } },
  preview: { port: 3000, strictPort: true, host: "localhost" },
  plugins: [
    tsConfigPaths(),
    tanstackStart({ router: { codeSplittingOptions: { defaultBehavior: [] } } }),
    ...(command === "build" ? [nitro({ preset: process.env["VERCEL"] ? "vercel" : "node-server", rollupConfig: { external: [/^@solana\/wallet-adapter/, /^@reown\//, /^@coinbase\//, /^@walletconnect\//, /^@x402\//] } } as never)] : []),
    viteReact(),
    tailwindcss(),
  ],
}));
