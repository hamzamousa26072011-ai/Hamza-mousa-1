// One question to the marking AI, streamed, from the browser.
//
// The server only connects the browser to a model and relays its answer. Watching the answer is
// done here: if it does not start, stops arriving, ends before it is finished or comes back
// empty, the same question is asked again and the server is told which models to skip.

export interface AskOptions {
  system: string;
  messages: any[];
  json?: boolean;
  vision?: boolean;
  signal?: AbortSignal;
  model?: string;
  maxTokens?: number;
}

const HEADERS_MS = 80000; // the server may try several providers before one starts
const IDLE_MS = 30000; // nothing at all arriving
const TEXT_MS = 100000; // models that think first must start writing by then
const TRIES = 5;
const BUSY_WAIT_MS = 13000; // the free tier counts requests per minute

/** An error that asking again cannot fix (today's free allowance is spent, for example). */
export class FatalAskError extends Error {
  fatal = true;
}

export async function askMarker(o: AskOptions): Promise<string> {
  const avoid: string[] = [];
  let last: any = null, busy = false;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    if (o.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (attempt) await new Promise((r) => setTimeout(r, busy ? BUSY_WAIT_MS : 700 * attempt));
    busy = false;
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    o.signal?.addEventListener("abort", stop);
    let timer: any, textTimer: any;
    const arm = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(stop, ms);
    };
    let model = "";
    try {
      arm(HEADERS_MS);
      const res = await fetch("/api/examiner/llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system: o.system,
          messages: o.messages,
          model: o.model || "",
          maxTokens: o.maxTokens || 8192,
          stream: true,
          json: !!o.json,
          avoid
        }),
        signal: ctl.signal
      });
      model = res.headers.get("x-engez-model") || "";
      if (!res.ok) {
        const j: any = await res.json().catch(() => ({}));
        if (j?.reason === "quota" || res.status === 401) throw new FatalAskError(j.error || "Sign in to use the AI features.");
        if (j?.reason === "busy") busy = true;
        throw new Error(j?.error || `The marking service answered with an error (${res.status}).`);
      }
      if (!res.body || (res.headers.get("content-type") || "").includes("application/json")) {
        const j: any = await res.json();
        const text = j.text || "";
        if (text.trim()) return text;
        throw new Error("empty answer");
      }
      const rd = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "", full = "", finished = false, tooLong = false;
      textTimer = setTimeout(stop, TEXT_MS);
      for (;;) {
        arm(IDLE_MS);
        const { done, value } = await rd.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const ls = buf.split("\n");
        buf = ls.pop() || "";
        for (const l of ls) {
          if (!l.startsWith("data:")) continue;
          const d = l.slice(5).trim();
          if (d === "[DONE]") {
            finished = true;
            continue;
          }
          let j: any;
          try {
            j = JSON.parse(d);
          } catch {
            continue;
          }
          if (j.error) throw new Error(typeof j.error === "string" ? j.error : j.error?.message || "error");
          const c = j.choices?.[0];
          const t = (typeof j.response === "string" ? j.response : "") || c?.delta?.content || j.text || "";
          if (t) {
            if (!full) clearTimeout(textTimer);
            full += t;
          }
          if (c?.finish_reason) finished = true;
          if (c?.finish_reason === "length") tooLong = true; // ran out of room: not the model's fault
        }
      }
      if (tooLong) model = "";
      if (finished && !tooLong && full.trim()) return full;
      throw new Error(full.trim() ? "the answer was cut off" : "empty answer");
    } catch (e: any) {
      if (o.signal?.aborted) throw e;
      if (e?.fatal) throw e;
      last = e;
      if (model) avoid.push(model);
      console.warn(`[ask] try ${attempt + 1} failed${model ? ` on ${model}` : ""}: ${String(e?.message || e).slice(0, 200)}`);
    } finally {
      clearTimeout(timer);
      clearTimeout(textTimer);
      o.signal?.removeEventListener("abort", stop);
    }
  }
  throw new Error(
    last?.name === "AbortError" || /cut off|empty answer/.test(String(last?.message))
      ? "The marking AI kept stalling. Please try again in a minute."
      : String(last?.message || "The marking service did not answer. Please try again.")
  );
}
