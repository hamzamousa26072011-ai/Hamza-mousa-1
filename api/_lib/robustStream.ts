// Opens a streamed model answer and hands the provider's own stream back untouched.
//
// The worker runs on Cloudflare's free plan, which allows about 10 ms of CPU per request, so it
// must not read the answer chunk by chunk: the stream is returned as the response body and the
// runtime relays it natively. All this file does is pick a provider that starts answering.
// Stalls, empty answers and cut-off answers are noticed by the browser (src/lib/igcse/ask.ts),
// which asks again with `avoid` naming the models that let it down.
import { NVIDIA_CHAT_URL, noThinking, hasNvidiaImages, normalizeNvidiaMessages, resolveNvidiaApiKey, selectNvidiaModels } from "./nvidia";
import { GEMINI_CHAT_URL, geminiBody, resolveGeminiKey, selectGeminiModels } from "./gemini";
import { openAiFetch, resolveOpenAiKey, selectOpenAiModels } from "./openai";
import { WORKERS_AI_TEXT_MODELS, WORKERS_AI_VISION_MODELS, workersAiBinding } from "./workersAi";

const OPEN_MS = 20000; // a provider that has not started answering by then is skipped
const TOTAL_MS = 70000;
// NVIDIA sometimes refuses every image for a while ("content safety screening is temporarily
// unavailable"). When it says so, images skip NVIDIA for two minutes instead of asking each time.
let nvidiaImagesDownUntil = 0;

export interface RobustOptions {
  system?: string;
  messages: any[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  /** Models the browser already tried without success in this job. */
  avoid?: string[];
  /** Let the model think before it writes: slower, for the hardest jobs. */
  think?: boolean;
}

export type Opened =
  | { ok: true; body: ReadableStream<Uint8Array>; model: string }
  | { ok: false; why: string[]; quota: boolean; busy: boolean };

type Source = { name: string; open: () => Promise<ReadableStream<Uint8Array> | null> };

const timeout = (ms: number) => new Promise<never>((_, rej) => setTimeout(() => rej(new Error("no answer in time")), ms));

export async function openStream(opts: RobustOptions): Promise<Opened> {
  const images = hasNvidiaImages(opts.messages);
  const messages = normalizeNvidiaMessages(opts.system, opts.messages);
  const max_tokens = Math.min(Number(opts.maxTokens) || 4096, 8192);
  // NVIDIA's text models think before they write, and the thinking counts against the same
  // limit, so they get twice the room: otherwise a long answer is cut off half way.
  const nvidia_max = images ? max_tokens : Math.min(max_tokens * 2, 16384);
  const temperature = opts.temperature ?? 0.2;
  const key = resolveNvidiaApiKey();
  const ai = workersAiBinding();
  const cfOnly = typeof opts.model === "string" && opts.model.startsWith("@cf/");
  const oKey = resolveOpenAiKey();
  const openai: Source[] =
    oKey && !cfOnly
      ? selectOpenAiModels(opts.model, images).map((model) => ({
          name: model,
          open: async () => {
            const ctl = new AbortController();
            const t = setTimeout(() => ctl.abort(), OPEN_MS);
            try {
              const r = await openAiFetch(model, opts, true, ctl.signal);
              if (!r.ok || !r.body) throw new Error(`HTTP ${r.status} ${(await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 700)}`);
              return r.body;
            } finally {
              clearTimeout(t);
            }
          }
        }))
      : [];
  const gKey = resolveGeminiKey();
  const gemini: Source[] =
    gKey && !cfOnly
      ? selectGeminiModels(opts.model).map((model) => ({
          name: model,
          open: async () => {
            const ctl = new AbortController();
            const t = setTimeout(() => ctl.abort(), OPEN_MS);
            try {
              const r = await fetch(GEMINI_CHAT_URL, {
                method: "POST",
                headers: { Authorization: `Bearer ${gKey}`, "Content-Type": "application/json", Accept: "text/event-stream" },
                body: geminiBody(model, opts, true),
                signal: ctl.signal
              });
              if (!r.ok || !r.body) throw new Error(`HTTP ${r.status} ${(await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 700)}`);
              return r.body;
            } finally {
              clearTimeout(t);
            }
          }
        }))
      : [];

  const nvidia: Source[] =
    key && !cfOnly
      ? selectNvidiaModels(images, opts.model).map((model) => ({
          name: model,
          open: async () => {
            const ctl = new AbortController();
            const t = setTimeout(() => ctl.abort(), OPEN_MS);
            try {
              const r = await fetch(NVIDIA_CHAT_URL, {
                method: "POST",
                headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "text/event-stream" },
                body: JSON.stringify({ model, messages, max_tokens: nvidia_max, temperature, stream: true, ...noThinking(model, !opts.think) }),
                signal: ctl.signal
              });
              if (!r.ok || !r.body) {
                if (images && r.status === 503) nvidiaImagesDownUntil = Date.now() + 120000;
                throw new Error(`HTTP ${r.status} ${(await r.text().catch(() => "")).slice(0, 120)}`);
              }
              return r.body;
            } finally {
              clearTimeout(t); // once it has started, the stream is left alone
            }
          }
        }))
      : [];
  const cfModels = [...new Set([...(cfOnly ? [opts.model as string] : []), ...(images ? WORKERS_AI_VISION_MODELS : WORKERS_AI_TEXT_MODELS)])];
  const cf: Source[] = ai
    ? cfModels.map((model) => ({
        name: model,
        open: async () => {
          const out = await Promise.race([ai.run(model, { messages, max_tokens, temperature, stream: true }), timeout(OPEN_MS)]);
          return out && typeof (out as any).getReader === "function" ? (out as ReadableStream<Uint8Array>) : null;
        }
      }))
    : [];
  // NVIDIA leads for both text and page images. The other services stand behind it and take
  // over at once when NVIDIA refuses or does not start answering.
  const nvImages = Date.now() < nvidiaImagesDownUntil ? [] : nvidia;
  let order: Source[] = images
    ? [...nvImages, ...openai, ...gemini.slice(0, 3), ...cf, ...gemini.slice(3)]
    : [...nvidia.slice(0, 1), ...openai, ...gemini.slice(0, 3), ...cf.slice(0, 1), ...nvidia.slice(1), ...gemini.slice(3), ...cf.slice(1)];
  const avoid = new Set(Array.isArray(opts.avoid) ? opts.avoid.map(String) : []);
  const fresh = order.filter((s) => !avoid.has(s.name));
  if (fresh.length) order = fresh;

  const why: string[] = [];
  const deadline = Date.now() + TOTAL_MS;
  let openAiSpent = false; // an account with no credit left says so for every model: ask once
  for (const src of order) {
    if (Date.now() > deadline) break;
    if (openAiSpent && openai.includes(src) && !src.name.endsWith(":free")) continue;
    try {
      const body = await src.open();
      if (body) return { ok: true, body, model: src.name };
      why.push(`${src.name}: no stream`);
    } catch (e: any) {
      const msg = String(e?.message || e);
      if (openai.includes(src) && !src.name.endsWith(":free") && /insufficient_quota|credit_balance_exhausted|invalid_api_key|billing_error|HTTP 40[12]/.test(msg) && !/in.flight/i.test(msg)) openAiSpent = true;
      why.push(`${src.name}: ${msg.slice(0, 900)}`);
      console.warn(`[stream] ${src.name} skipped: ${msg.slice(0, 260)}`);
    }
  }
  console.warn(`[stream] no provider answered: ${why.join(" | ").slice(0, 900)}`);
  // Cloudflare's free plan gives a daily allowance; when it is spent every model there says so.
  // Free allowances: Cloudflare's is per day; Gemini's are per day and per minute, for each model.
  const spent = (w: string) => /daily free allocation|4006|per day|insufficient_quota|exceeded your current quota|billing_error|HTTP 402/i.test(w);
  const busy = why.some((w) => /HTTP 429/.test(w) && !spent(w));
  const quota = !busy && why.length > 0 && why.some(spent) && why.every((w) => spent(w) || /HTTP 4\d\d/.test(w));
  return { ok: false, why, quota, busy };
}
