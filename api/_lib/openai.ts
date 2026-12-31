// Chat models reached through an OpenAI-style API. Three services speak it and the worker may
// hold a key for any of them (worker/index.ts puts the secrets on globalThis):
//   `openroute` OpenRouter, `chatgpt` OpenAI itself, `apinex` the APInex reseller.
// The first one that has a key is used. All of them read page images and text and stream in the
// format the browser already parses, so the stream can be handed on untouched.
import { normalizeNvidiaMessages } from "./nvidia";

type Kind = "openrouter" | "openai" | "apinex";
interface Gateway {
  kind: Kind;
  key: string;
  url: string;
  /** Tried in this order; the browser names any that let it down and the next one is used. */
  vision: string[];
  text: string[];
  accepts: RegExp;
}

const env = () => (typeof process !== "undefined" && process.env ? process.env : ({} as Record<string, string | undefined>));
const pick = (...v: any[]) => {
  for (const k of v) if (typeof k === "string" && k.trim().length > 20) return k.trim();
  return "";
};

// The paid model leads: with credit on the account it answers in seconds and has its own limits.
// Without credit it is refused at once and the free models take over; those share a pool that is
// often rate-limited, so a paper can take minutes on them.
export const OPENROUTER_VISION = ["openai/gpt-6-luna", "google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free", "nvidia/nemotron-3.5-super-vl:free", "particle-ai/particle-1:free"];
export const OPENROUTER_TEXT = ["openai/gpt-6-luna", "google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free", "z-ai/glm-5.3:free", "nvidia/nemotron-3.5-lightning:free"];
export const OPENAI_MODELS = ["gpt-5.4-mini", "gpt-5.4", "gpt-4.1-mini", "gpt-4.1"];
export const APINEX_MODELS = ["free/gpt-6-luna"];

export function gateway(): Gateway | null {
  const g = globalThis as any, e = env();
  const or = pick(g.__ENGEZ_OPENROUTER_KEY, e.openroute, e.openrouter, e.OPENROUTER_API_KEY);
  if (or) return { kind: "openrouter", key: or, url: "https://openrouter.ai/api/v1/chat/completions", vision: OPENROUTER_VISION, text: OPENROUTER_TEXT, accepts: /^[~a-z0-9.-]+\/[\w.:-]+$/i };
  const oa = pick(g.__ENGEZ_OPENAI_KEY, e.chatgpt, e.CHATGPT, e.OPENAI_API_KEY);
  if (oa) return { kind: "openai", key: oa, url: "https://api.openai.com/v1/chat/completions", vision: OPENAI_MODELS, text: OPENAI_MODELS, accepts: /^(gpt-|o\d|chatgpt-)/ };
  const ax = pick(g.__ENGEZ_APINEX_KEY, e.apinex, e.APINEX_API_KEY);
  if (ax) return { kind: "apinex", key: ax, url: "https://api.apinex.bond/v1/chat/completions", vision: APINEX_MODELS, text: APINEX_MODELS, accepts: /^(free\/|gpt-)/ };
  return null;
}

export const resolveOpenAiKey = (): string => gateway()?.key || "";
export const gatewayKind = (): Kind | "" => gateway()?.kind || "";

export function selectOpenAiModels(requested?: string, images = false): string[] {
  const gw = gateway();
  if (!gw) return [];
  const list = [...(images ? gw.vision : gw.text)];
  if (requested && !requested.startsWith("@cf/") && gw.accepts.test(requested)) list.unshift(requested.trim());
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

/** OpenAI's GPT-5 and later think before they write and take no temperature. */
const thinks = (model: string) => !/^gpt-4/.test(model);

export function openAiBody(gw: Gateway, model: string, o: OpenAiOptions, stream: boolean, effort = true) {
  const max = Number(o.maxTokens) || 4096;
  const messages = normalizeNvidiaMessages(o.system, o.messages);
  if (gw.kind !== "openai")
    // thinking models spend part of the limit on thinking, so they get twice the room
    return JSON.stringify({
      model,
      messages,
      // OpenRouter sets aside the cost of the whole limit while a request runs, so a small
      // balance cannot carry several large limits at once: ask for no more than is needed
      max_tokens: gw.kind === "openrouter" ? Math.min(max, 8192) : Math.min(max * 2, 16384),
      temperature: o.temperature ?? 0.2,
      // long thinking makes a marking batch take over a minute; keep it short and out of the stream
      ...(gw.kind === "openrouter" ? { reasoning: { effort: "low", exclude: true } } : {}),
      stream
    });
  return JSON.stringify({
    model,
    messages,
    ...(thinks(model)
      ? { max_completion_tokens: Math.min(max * 2, 32768), ...(effort ? { reasoning_effort: "low" } : {}) }
      : { max_completion_tokens: Math.min(max, 16384), temperature: o.temperature ?? 0.2 }),
    stream
  });
}

/** Sends one request; an OpenAI model that refuses the thinking setting is asked again without it. */
export async function openAiFetch(model: string, o: OpenAiOptions, stream: boolean, signal: AbortSignal): Promise<Response> {
  const gw = gateway();
  if (!gw) return new Response("no key", { status: 401 });
  const send = (effort: boolean) =>
    fetch(gw.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${gw.key}`,
        "Content-Type": "application/json",
        ...(stream ? { Accept: "text/event-stream" } : {}),
        ...(gw.kind === "openrouter" ? { "HTTP-Referer": "https://engeznafsak.com", "X-Title": "Engez Nafsak" } : {})
      },
      body: openAiBody(gw, model, o, stream, effort),
      signal
    });
  let r = await send(true);
  // a small OpenRouter balance is briefly held by the requests already running: wait for them
  for (let i = 0; i < 5 && r.status === 402 && gw.kind === "openrouter" && !signal.aborted; i++) {
    const t = await r.text().catch(() => "");
    if (!/in.flight/i.test(t)) return new Response(t, { status: 402 });
    await new Promise((res) => setTimeout(res, 2500));
    r = await send(true);
  }
  if (r.status === 400 && gw.kind === "openai" && thinks(model)) {
    const t = await r.text().catch(() => "");
    if (/reasoning/i.test(t)) r = await send(false);
    else return new Response(t, { status: 400 });
  }
  return r;
}

/** One whole (not streamed) answer. */
export async function askOpenAi(o: OpenAiOptions & { images?: boolean }): Promise<{ text: string; model: string } | null> {
  if (!gateway()) return null;
  const deadline = Date.now() + (o.totalMs ?? 90000);
  for (const model of selectOpenAiModels(o.model, !!o.images)) {
    const left = deadline - Date.now();
    if (left < 3000) break;
    try {
      const r = await openAiFetch(model, o, false, AbortSignal.timeout(Math.min(left, o.timeoutMs ?? 60000)));
      if (!r.ok) {
        console.warn(`[gateway] ${model} HTTP ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
        if (r.status === 401 || r.status === 402 || r.status === 403) return null;
        continue;
      }
      const j: any = await r.json();
      const text = String(j.choices?.[0]?.message?.content || "").trim();
      if (text) return { text, model };
    } catch (e: any) {
      console.warn(`[gateway] ${model} failed: ${String(e?.message || e).slice(0, 200)}`);
    }
  }
  return null;
}
