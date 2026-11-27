export type LlmResult = {
  text: string;
  provider: string;
  model: string;
};

const DEFAULT_GROQ = "llama-3.3-70b-versatile";
const DEFAULT_GEMINI = "gemini-2.0-flash";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export function llmAvailable(): boolean {
  return Boolean((process.env["GROQ_API_KEY"] ?? "").trim() || (process.env["GEMINI_API_KEY"] ?? "").trim());
}

function timeoutMs(): number {
  const n = Number(process.env["LLM_TIMEOUT_MS"] ?? "30000");
  return Number.isFinite(n) && n > 0 ? n : 30_000;
}

function order(): string[] {
  const raw = (process.env["LLM_PROVIDER_ORDER"] ?? "groq,gemini").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return raw.length ? raw : ["groq", "gemini"];
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs());
  try {
    return await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function groqComplete(system: string, user: string): Promise<LlmResult> {
  const key = (process.env["GROQ_API_KEY"] ?? "").trim();
  const model = (process.env["GROQ_MODEL"] ?? DEFAULT_GROQ).trim() || DEFAULT_GROQ;
  if (!key) throw new Error("GROQ_API_KEY missing");
  const res = await post(GROQ_URL, { authorization: `Bearer ${key}` }, {
    model,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message ?? `Groq HTTP ${res.status}`);
  const text = json.choices?.[0]?.message?.content;
  if (!text) throw new Error("Groq returned an empty reply");
  return { text, provider: "groq", model };
}

async function geminiComplete(system: string, user: string): Promise<LlmResult> {
  const key = (process.env["GEMINI_API_KEY"] ?? "").trim();
  const model = (process.env["GEMINI_MODEL"] ?? DEFAULT_GEMINI).trim() || DEFAULT_GEMINI;
  if (!key) throw new Error("GEMINI_API_KEY missing");
  const url = `${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent`;
  const res = await post(url, { "x-goog-api-key": key }, {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: { temperature: 0, responseMimeType: "application/json" },
  });
  const json = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    error?: { message?: string };
  };
  if (!res.ok) throw new Error(json.error?.message ?? `Gemini HTTP ${res.status}`);
  const text = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  if (!text) throw new Error("Gemini returned an empty reply");
  return { text, provider: "gemini", model };
}

export async function completeJson(system: string, user: string): Promise<LlmResult> {
  const errors: string[] = [];
  for (const name of order()) {
    try {
      if (name === "groq" && (process.env["GROQ_API_KEY"] ?? "").trim()) return await groqComplete(system, user);
      if (name === "gemini" && (process.env["GEMINI_API_KEY"] ?? "").trim()) return await geminiComplete(system, user);
    } catch (e) {
      errors.push(`${name}: ${(e as Error).message}`);
    }
  }
  throw new Error(errors.length ? `All LLM providers failed (${errors.join("; ")})` : "AI unavailable — no GROQ_API_KEY or GEMINI_API_KEY");
}
