/**
 * Shared NVIDIA NIM API client for Engez Nafsak.
 * Reads the server-side `nvidea` secret (never exposed to the client)
 * and uses standard `fetch` so it runs identically in Express, Vercel, and Cloudflare Workers.
 */

export const NVIDIA_CHAT_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
export const NVIDIA_MODELS_URL = "https://integrate.api.nvidia.com/v1/models";

// Checked against NVIDIA's live /v1/models list. The older meta/llama-3.x models now answer HTTP 410 (retired).
export const NVIDIA_TEXT_MODELS = [
  "nvidia/nemotron-3-ultra-550b-a55b",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
  "minimaxai/minimax-m3.1-flash",
];

export const NVIDIA_VISION_MODELS = [
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
];

function cleanCandidateKey(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().replace(/^["']|["']$/g, "");
  if (trimmed.length < 12) return "";
  if (/^(your[_-]|placeholder|changeme|example|none|null|undefined)/i.test(trimmed)) return "";
  return trimmed;
}

export function resolveNvidiaApiKey(overrideKey?: string): string {
  const fromOverride = cleanCandidateKey(overrideKey);
  if (fromOverride) return fromOverride;

  const env = typeof process !== "undefined" && process.env ? process.env : ({} as Record<string, string | undefined>);
  const globalKey = (globalThis as any)?.__ENGEZ_NVIDEA_KEY;

  const candidates = [
    env.nvidea,
    env.NVIDEA,
    env.NVIDIA_API_KEY,
    env.NVIDIA_NIM_API_KEY,
    globalKey,
  ];

  for (const candidate of candidates) {
    const valid = cleanCandidateKey(candidate);
    if (valid) return valid;
  }

  return "";
}

export function hasNvidiaImages(messages: any[]): boolean {
  if (!Array.isArray(messages)) return false;
  return messages.some((m) => {
    if (!m) return false;
    if (m.imageUrl || (Array.isArray(m.imageUrls) && m.imageUrls.length > 0)) return true;
    if (Array.isArray(m.content)) {
      return m.content.some(
        (p: any) =>
          Boolean(p?.image) ||
          Boolean(p?.image_url) ||
          p?.type === "image_url"
      );
    }
    return false;
  });
}

function toDataUrl(rawImage: string, mimeType = "image/jpeg"): string {
  const str = String(rawImage || "").trim();
  if (!str) return "";
  if (str.startsWith("data:") || str.startsWith("http://") || str.startsWith("https://")) {
    return str;
  }
  const cleanB64 = str.replace(/\s+/g, "");
  let detected = mimeType;
  if (cleanB64.startsWith("iVBORw0KGgo")) detected = "image/png";
  else if (cleanB64.startsWith("UklGR")) detected = "image/webp";
  return `data:${detected};base64,${cleanB64}`;
}

export function normalizeNvidiaMessages(system: string | undefined, messages: any[]): any[] {
  const out: any[] = [];
  if (typeof system === "string" && system.trim()) {
    out.push({ role: "system", content: system.trim() });
  }

  for (const m of Array.isArray(messages) ? messages : []) {
    if (!m) continue;
    const role = m.role === "assistant" || m.role === "model" ? "assistant" : m.role === "system" ? "system" : "user";

    const extraImages: string[] = [];
    if (typeof m.imageUrl === "string" && m.imageUrl.trim()) extraImages.push(m.imageUrl);
    if (Array.isArray(m.imageUrls)) {
      for (const u of m.imageUrls) {
        if (typeof u === "string" && u.trim()) extraImages.push(u);
      }
    }

    if (Array.isArray(m.content)) {
      const parts: any[] = [];
      for (const p of m.content) {
        if (!p) continue;
        if (p.type === "image_url" && p.image_url?.url) {
          parts.push({ type: "image_url", image_url: { url: p.image_url.url } });
        } else if (p.image && typeof p.image === "string") {
          const url = toDataUrl(p.image, p.mimeType || "image/jpeg");
          if (url) parts.push({ type: "image_url", image_url: { url } });
        } else if (typeof p.text === "string" && p.text.trim()) {
          parts.push({ type: "text", text: p.text });
        }
      }
      for (const img of extraImages) {
        const url = toDataUrl(img);
        if (url) parts.push({ type: "image_url", image_url: { url } });
      }
      if (parts.length > 0) out.push({ role, content: parts });
    } else {
      const text = typeof m.content === "string" ? m.content : typeof m.text === "string" ? m.text : String(m.content ?? "");
      if (extraImages.length > 0) {
        const parts: any[] = [];
        if (text.trim()) parts.push({ type: "text", text });
        for (const img of extraImages) {
          const url = toDataUrl(img);
          if (url) parts.push({ type: "image_url", image_url: { url } });
        }
        out.push({ role, content: parts });
      } else if (text.trim()) {
        out.push({ role, content: text });
      }
    }
  }

  return out;
}

/** Nemotron Ultra thinks before it writes. Short jobs (planner, pings) answer faster without it. */
export const noThinking = (model: string, off?: boolean) =>
  off && model.startsWith("nvidia/nemotron-3-ultra") ? { chat_template_kwargs: { enable_thinking: false } } : {};

export function selectNvidiaModels(hasImages: boolean, requestedModel?: string): string[] {
  const env = typeof process !== "undefined" && process.env ? process.env : ({} as Record<string, string | undefined>);
  const base = hasImages ? NVIDIA_VISION_MODELS : NVIDIA_TEXT_MODELS;
  const envOverride = hasImages ? env.NVIDIA_VISION_MODEL : env.NVIDIA_MODEL;
  const list: string[] = [];

  if (requestedModel && requestedModel.includes("/")) {
    list.push(requestedModel.trim());
  }
  if (envOverride && envOverride.trim()) {
    list.push(envOverride.trim());
  }
  for (const m of base) {
    if (!list.includes(m)) list.push(m);
  }
  return list;
}

export function extractJsonFromText(raw: string): any | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fences if present
    const unfenced = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    try {
      return JSON.parse(unfenced);
    } catch {
      const firstObj = unfenced.indexOf("{");
      const lastObj = unfenced.lastIndexOf("}");
      if (firstObj !== -1 && lastObj > firstObj) {
        try {
          return JSON.parse(unfenced.slice(firstObj, lastObj + 1));
        } catch {
          // continue
        }
      }
      const firstArr = unfenced.indexOf("[");
      const lastArr = unfenced.lastIndexOf("]");
      if (firstArr !== -1 && lastArr > firstArr) {
        try {
          return JSON.parse(unfenced.slice(firstArr, lastArr + 1));
        } catch {
          return null;
        }
      }
      return null;
    }
  }
}

export interface NvidiaCallOptions {
  key?: string;
  system?: string;
  messages: any[];
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  /** Overall deadline across every model tried (ms). Default 110000. */
  totalMs?: number;
  model?: string;
  /** Skip the model's thinking step: faster, for short simple jobs. */
  fast?: boolean;
}

export async function askNvidia(opts: NvidiaCallOptions): Promise<{ text: string; model: string } | null> {
  const apiKey = resolveNvidiaApiKey(opts.key);
  if (!apiKey) return null;

  const hasImages = hasNvidiaImages(opts.messages);
  const payloadMessages = normalizeNvidiaMessages(opts.system, opts.messages);
  if (payloadMessages.length === 0) return null;

  const models = selectNvidiaModels(hasImages, opts.model);
  const timeoutMs = opts.timeoutMs ?? (hasImages ? 35000 : 25000);
  const maxTokens = Math.min(Number(opts.maxTokens) || 4096, 8192);
  const temperature = opts.temperature ?? (opts.json ? 0.1 : 0.4);
  const deadline = Date.now() + (opts.totalMs ?? 110000);

  for (const model of models) {
    const left = deadline - Date.now();
    if (left < 4000) break;
    // Some NVIDIA NIM endpoints don't support response_format; retry once without it on HTTP 400/422.
    const jsonModes = opts.json && !hasImages ? [true, false] : [false];
    for (const useJsonFormat of jsonModes) {
      try {
        const res = await fetch(NVIDIA_CHAT_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            model,
            messages: payloadMessages,
            max_tokens: maxTokens,
            temperature,
            stream: false,
            ...noThinking(model, opts.fast),
            ...(useJsonFormat ? { response_format: { type: "json_object" } } : {}),
          }),
          signal: AbortSignal.timeout(Math.min(timeoutMs, left)),
        });

        if (res.ok) {
          const data: any = await res.json();
          const content = data?.choices?.[0]?.message?.content;
          const text =
            typeof content === "string"
              ? content.trim()
              : Array.isArray(content)
              ? content.map((p: any) => p?.text || "").join("").trim()
              : "";
          if (text) {
            return { text, model };
          }
          break;
        }

        const detail = (await res.text().catch(() => "")).slice(0, 300);
        console.warn(`[nvidia] ${model} HTTP ${res.status}: ${detail}`);
        if (useJsonFormat && (res.status === 400 || res.status === 422)) {
          continue;
        }
        // Auth error (401/403) won't succeed on another model either
        if (res.status === 401 || res.status === 403) {
          return null;
        }
        break;
      } catch (e: any) {
        console.warn(`[nvidia] ${model} failed: ${e?.name || ""} ${e?.message || e}`);
        break;
      }
    }
  }

  return null;
}

export async function streamNvidia(opts: NvidiaCallOptions): Promise<{ response: Response; model: string } | null> {
  const apiKey = resolveNvidiaApiKey(opts.key);
  if (!apiKey) return null;

  const hasImages = hasNvidiaImages(opts.messages);
  const payloadMessages = normalizeNvidiaMessages(opts.system, opts.messages);
  if (payloadMessages.length === 0) return null;

  const models = selectNvidiaModels(hasImages, opts.model);
  const timeoutMs = opts.timeoutMs ?? 30000;
  const maxTokens = Math.min(Number(opts.maxTokens) || 4096, 8192);
  const temperature = opts.temperature ?? 0.5;

  for (const model of models) {
    try {
      const res = await fetch(NVIDIA_CHAT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          model,
          messages: payloadMessages,
          max_tokens: maxTokens,
          temperature,
          stream: true,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.ok && res.body) {
        return { response: res, model };
      }
      if (res.status === 401 || res.status === 403) {
        return null;
      }
    } catch {
      // try next model
    }
  }

  return null;
}

export async function testNvidiaKey(overrideKey?: string): Promise<{
  ok: boolean;
  status: number;
  model?: string;
  message: string;
}> {
  const apiKey = resolveNvidiaApiKey(overrideKey);
  if (!apiKey) {
    return {
      ok: false,
      status: 400,
      message: "NVIDIA API secret (nvidea) is not configured on the server.",
    };
  }

  try {
    const res = await fetch(NVIDIA_MODELS_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      return {
        ok: true,
        status: 200,
        model: NVIDIA_TEXT_MODELS[0],
        message: "NVIDIA NIM API (nvidea secret) is authenticated and active across Engez Nafsak.",
      };
    }
    return {
      ok: false,
      status: res.status,
      message: `NVIDIA API returned HTTP ${res.status}.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 502,
      message: `Could not reach NVIDIA API: ${err?.message || "network error"}`,
    };
  }
}
