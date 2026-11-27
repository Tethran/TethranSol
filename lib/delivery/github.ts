import type { FetchedSource } from "./types";

const UA = "tethran-solana-demo (Dev3pack 2026)";
const MAX = 12_000;

export interface ParsedGithub {
  owner: string;
  repo: string;
  pull?: number;
}

export function parseGithubUrl(raw: string): ParsedGithub | null {
  const t = raw.trim();
  if (!t) return null;
  try {
    const u = new URL(t.includes("://") ? t : `https://${t}`);
    if (!/^(www\.)?github\.com$/i.test(u.hostname)) return null;
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0]!;
    const repo = parts[1]!.replace(/\.git$/, "");
    if (parts[2] === "pull" && parts[3] && /^\d+$/.test(parts[3])) {
      return { owner, repo, pull: Number(parts[3]) };
    }
    return { owner, repo };
  } catch {
    return null;
  }
}

async function gh(path: string, accept?: string): Promise<{ ok: boolean; status: number; text: string }> {
  const headers: Record<string, string> = { "user-agent": UA, accept: accept ?? "application/vnd.github+json" };
  const token = (process.env["GITHUB_TOKEN"] ?? process.env["GH_TOKEN"] ?? "").trim();
  if (token) headers["authorization"] = `Bearer ${token}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

function clip(s: string): string {
  return s.length > MAX ? `${s.slice(0, MAX)}\n…[truncated]` : s;
}

export async function fetchGithub(raw: string): Promise<FetchedSource> {
  const parsed = parseGithubUrl(raw);
  if (!parsed) {
    return { kind: "github-repo", fetchedVia: "github-api", url: raw, title: "", text: "", error: "Not a GitHub repository or pull request URL" };
  }
  const url = raw.trim();
  try {
    if (parsed.pull) {
      const [pr, files, readme] = await Promise.all([
        gh(`/repos/${parsed.owner}/${parsed.repo}/pulls/${parsed.pull}`),
        gh(`/repos/${parsed.owner}/${parsed.repo}/pulls/${parsed.pull}/files`),
        gh(`/repos/${parsed.owner}/${parsed.repo}/readme`, "application/vnd.github.raw"),
      ]);
      if (!pr.ok) {
        return { kind: "github-pr", fetchedVia: "github-api", url, title: "", text: "", error: `GitHub PR fetch failed (${pr.status})` };
      }
      const meta = JSON.parse(pr.text) as { title?: string; body?: string; user?: { login?: string } };
      const fileList = files.ok ? (JSON.parse(files.text) as { filename?: string; status?: string; patch?: string }[]) : [];
      const patches = fileList
        .slice(0, 20)
        .map((f) => `### ${f.status ?? "file"} ${f.filename ?? ""}\n${f.patch ?? ""}`)
        .join("\n\n");
      const text = clip(
        `PR: ${meta.title ?? ""}\nAuthor: ${meta.user?.login ?? ""}\n\n${meta.body ?? ""}\n\n${patches}\n\nREADME:\n${readme.ok ? readme.text : "(no readme)"}`,
      );
      return { kind: "github-pr", fetchedVia: "github-api", url, title: meta.title ?? `${parsed.owner}/${parsed.repo}#${parsed.pull}`, text };
    }
    const [repo, readme] = await Promise.all([
      gh(`/repos/${parsed.owner}/${parsed.repo}`),
      gh(`/repos/${parsed.owner}/${parsed.repo}/readme`, "application/vnd.github.raw"),
    ]);
    if (!repo.ok) {
      return { kind: "github-repo", fetchedVia: "github-api", url, title: "", text: "", error: `GitHub repo fetch failed (${repo.status})` };
    }
    const meta = JSON.parse(repo.text) as { full_name?: string; description?: string; default_branch?: string };
    const text = clip(
      `Repo: ${meta.full_name ?? `${parsed.owner}/${parsed.repo}`}\n${meta.description ?? ""}\nDefault branch: ${meta.default_branch ?? ""}\n\nREADME:\n${readme.ok ? readme.text : "(no readme)"}`,
    );
    return { kind: "github-repo", fetchedVia: "github-api", url, title: meta.full_name ?? `${parsed.owner}/${parsed.repo}`, text };
  } catch (e) {
    return { kind: parsed.pull ? "github-pr" : "github-repo", fetchedVia: "github-api", url, title: "", text: "", error: (e as Error).message };
  }
}
