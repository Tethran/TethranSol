import fs from "node:fs";
import path from "node:path";

export function dataDir(): string {
  const env = (process.env["TETHRAN_DATA_DIR"] ?? "").trim();
  if (env) return path.resolve(env);
  const cwd = process.cwd();
  const candidates = [
    path.resolve(cwd, "data"),
    path.resolve(cwd, "..", "data"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0] ?? path.resolve(cwd, "data");
}

export function storeFile(): string {
  return path.join(dataDir(), "store.json");
}
