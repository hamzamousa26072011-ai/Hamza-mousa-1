// OpenAI (ChatGPT). The key is the worker secret `chatgpt` (worker/index.ts puts it on
// globalThis). It reads page images and text and streams in the format the browser already
// parses, so its stream can be handed on untouched.
import { normalizeNvidiaMessages } from "./nvidia";

export const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";

/** Tried in this order; the browser names any that let it down and the next one is used. */
export const OPENAI_MODELS = ["gpt-5.4-mini", "gpt-5.4", "gpt-4.1-mini", "gpt-4.1"];

export function resolveOpenAiKey(): string {
  const env = typeof process !== "undefined" && process.env ? process.env : ({} as Record<string, string | undefined>);
  const k = (globalThis as any)?.__ENGEZ_OPENAI_KEY || env.chatgpt || env.CHATGPT || env.OPENAI_API_KEY || "";
  return typeof k === "string" && k.trim().length > 20 ? k.trim() : "";
}

export function selectOpenAiModels(requested?: string): string[] {
  const list = [...OPENAI_MODELS];
  if (requested && /^(gpt-|o\d|chatgpt-)/.test(requested)) list.unshift(requested.trim());
  return [...new Set(list)];
}

export interface OpenAiOptions {
  system?: string;
  messages: any[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  totalMs?: number;
}

/** GPT-5 and later think before they write and take no temperature; GPT-4 models are plain. */
const thinks = (model: string) => !/^gpt-4/.test(model);

export function openAiBody(model: string, o: OpenAiOptions, stream: boolean, effort = true) {
  const max = Number(o.maxTokens) || 4096;
  return JSON.stringify({
    model,
    messages: normalizeNvidiaMessages(o.system, o.messages),
    ...(thinks(model)
      ? { max_completion_tokens: Math.min(max * 2, 32768), ...(effort ? { reasoning_effort: "low" } : {}) }
      : { max_completion_tokens: Math.min(max, 16384), temperature: o.temperature ?? 0.2 }),
    stream
  });
}

/** Sends one request; a model that refuses the thinking setting is asked again without it. */
export async function openAiFetch(key: string, model: string, o: OpenAiOptions, stream: boolean, signal: AbortSignal): Promise<Response> {
  const send = (effort: boolean) =>
    fetch(OPENAI_CHAT_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(stream ? { Accept: "text/event-stream" } : {}) },
      body: openAiBody(model, o, stream, effort),
      signal
    });
  let r = await send(true);
  if (r.status === 400 && thinks(model)) {
    const t = await r.text().catch(() => "");
    if (/reasoning_effort|reasoning/i.test(t)) r = await send(false);
    else return new Response(t, { status: 400 });
  }
  return r;
}

/** One whole (not streamed) answer. */
export async function askOpenAi(o: OpenAiOptions): Promise<{ text: string; model: string } | null> {
  const key = resolveOpenAiKey();
  if (!key) return null;
  const deadline = Date.now() + (o.totalMs ?? 90000);
  for (const model of selectOpenAiModels(o.model)) {
    const left = deadline - Date.now();
    if (left < 3000) break;
    try {
      const r = await openAiFetch(key, model, o, false, AbortSignal.timeout(Math.min(left, o.timeoutMs ?? 60000)));
      if (!r.ok) {
        console.warn(`[openai] ${model} HTTP ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
        if (r.status === 401 || r.status === 403) return null;
        continue;
      }
      const j: any = await r.json();
      const text = String(j.choices?.[0]?.message?.content || "").trim();
      if (text) return { text, model };
    } catch (e: any) {
      console.warn(`[openai] ${model} failed: ${String(e?.message || e).slice(0, 200)}`);
    }
  }
  return null;
}
