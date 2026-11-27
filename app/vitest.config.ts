import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@escrow": path.resolve(__dirname, "../lib/escrow/index.ts"),
      "@actions": path.resolve(__dirname, "../lib/actions/index.ts"),
      "@offramp": path.resolve(__dirname, "../lib/offramp/index.ts"),
      "@delivery": path.resolve(__dirname, "../lib/delivery/index.ts"),
      "@store": path.resolve(__dirname, "../lib/store/index.ts"),
      "@market": path.resolve(__dirname, "../lib/store/public.ts"),
      "@demo": path.resolve(__dirname, "../lib/demo/index.ts"),
    },
  },
});
