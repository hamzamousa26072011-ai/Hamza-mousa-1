// Google Gemini, through its OpenAI-compatible endpoint. The key is the worker secret `gemeni`
// (worker/index.ts puts it on globalThis). Gemini reads page images and text, and answers in the
// same streamed format as the other providers, so its stream can be handed on untouched.
import { normalizeNvidiaMessages } from "./nvidia";

export const GEMINI_CHAT_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

/**
 * Each model has its own free allowance. On the free tier the full Flash models allow only about
 * 20 requests a day, and one paper needs about that many, so the light models lead: they read a
 * page in about a second and mark a batch in about eight. The rest stand behind them.
 */
export const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemma-4-31b-it",
  "gemini-3.5-flash",
  "gemini-3.8-flash"
];

export function resolveGeminiKey(): string {
  const env = typeof process !== "undefined" && process.env ? process.env : ({} as Record<string, string | undefined>);
  const k = (globalThis as any)?.__ENGEZ_GEMINI_KEY || env.gemeni || env.GEMENI || env.GEMINI_API_KEY || env.GOOGLE_API_KEY || "";
  return typeof k === "string" && k.trim().length > 20 ? k.trim() : "";
}

export function selectGeminiModels(requested?: string): string[] {
  const list = [...GEMINI_MODELS];
  if (requested && /^(gemini|gemma)-/.test(requested)) list.unshift(requested.trim());
  return [...new Set(list)];
}

export interface GeminiOptions {
  system?: string;
  messages: any[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
  timeoutMs?: number;
  totalMs?: number;
}

export function geminiBody(model: string, o: GeminiOptions, stream: boolean) {
  return JSON.stringify({
    model,
    messages: normalizeNvidiaMessages(o.system, o.messages),
    // Gemini thinks before it writes and the thinking counts against this limit
    max_tokens: Math.min((Number(o.maxTokens) || 4096) * 2, 32768),
    temperature: o.temperature ?? 0.2,
    ...(model.startsWith("gemma") ? {} : { reasoning_effort: "low" }), // Gemma has no thinking setting
    stream
  });
}

/** One whole (not streamed) answer. */
export async function askGemini(o: GeminiOptions): Promise<{ text: string; model: string } | null> {
  const key = resolveGeminiKey();
  if (!key) return null;
  const deadline = Date.now() + (o.totalMs ?? 90000);
  for (const model of selectGeminiModels(o.model)) {
    const left = deadline - Date.now();
    if (left < 3000) break;
    try {
      const r = await fetch(GEMINI_CHAT_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: geminiBody(model, o, false),
        signal: AbortSignal.timeout(Math.min(left, o.timeoutMs ?? 60000))
      });
      if (!r.ok) {
        console.warn(`[gemini] ${model} HTTP ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
        if (r.status === 401 || r.status === 403) return null;
        continue;
      }
      const j: any = await r.json();
      const text = String(j.choices?.[0]?.message?.content || "").trim();
      if (text) return { text, model };
    } catch (e: any) {
      console.warn(`[gemini] ${model} failed: ${String(e?.message || e).slice(0, 200)}`);
    }
  }
  return null;
}
