// Cloudflare Workers AI: the backup AI that runs on the site's own Cloudflare account, through
// the "AI" binding in wrangler.jsonc, so it needs no key. It answers when NVIDIA does not, and
// it reads page images, which matters when NVIDIA's image models are down.
import { hasNvidiaImages, normalizeNvidiaMessages } from "./nvidia";

/** Models that read page images, fastest accurate reader first (about 3 s a page, even six at once). */
export const WORKERS_AI_VISION_MODELS = [
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/google/gemma-4-26b-a4b-it",
  "@cf/mistralai/mistral-small-3.1-24b-instruct",
  "@cf/qwen/qwen3.8-27b",
];

/** For text (marking, chat): the most careful first. */
export const WORKERS_AI_TEXT_MODELS = [
  "@cf/google/gemma-4-26b-a4b-it",
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/mistralai/mistral-small-3.1-24b-instruct",
  "@cf/qwen/qwen3.8-27b",
];

export function workersAiBinding(): any {
  const ai = (globalThis as any).__ENGEZ_AI;
  return ai && typeof ai.run === "function" ? ai : null;
}

export interface WorkersAiOptions {
  system?: string;
  messages: any[];
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
  /** Overall deadline across every model tried (ms). */
  totalMs?: number;
  /** A Workers AI model ("@cf/...") to try first. */
  model?: string;
}

const textOf = (out: any): string => {
  if (!out) return "";
  if (typeof out === "string") return out;
  if (typeof out.response === "string") return out.response;
  if (out.response && typeof out.response === "object") return JSON.stringify(out.response);
  const c = out.choices?.[0]?.message?.content;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((p: any) => p?.text || "").join("");
  return "";
};

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms} ms`)), ms))]);

export async function askWorkersAi(opts: WorkersAiOptions): Promise<{ text: string; model: string } | null> {
  const ai = workersAiBinding();
  if (!ai) return null;
  const images = hasNvidiaImages(opts.messages);
  const list = [...(images ? WORKERS_AI_VISION_MODELS : WORKERS_AI_TEXT_MODELS)];
  if (opts.model && opts.model.startsWith("@cf/")) list.unshift(opts.model);
  const messages = normalizeNvidiaMessages(opts.system, opts.messages);
  if (!messages.length) return null;
  const deadline = Date.now() + (opts.totalMs ?? 100000);
  for (const model of [...new Set(list)]) {
    const left = deadline - Date.now();
    if (left < 4000) break;
    try {
      const out = await withTimeout(
        ai.run(model, {
          messages,
          max_tokens: Math.min(Number(opts.maxTokens) || 4096, 8192),
          temperature: opts.temperature ?? (opts.json ? 0.1 : 0.4)
        }),
        Math.min(left, 90000)
      );
      const text = textOf(out).trim();
      if (text) return { text, model };
      console.warn(`[workers-ai] ${model} returned no text`);
    } catch (e: any) {
      console.warn(`[workers-ai] ${model} failed: ${String(e?.message || e).slice(0, 300)}`);
    }
  }
  return null;
}
