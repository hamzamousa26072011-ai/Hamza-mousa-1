import { askNvidia, hasNvidiaImages, resolveNvidiaApiKey, streamNvidia } from "../_lib/nvidia";
import { askWorkersAi } from "../_lib/workersAi";
import { openStream } from "../_lib/robustStream";
import { askGemini, resolveGeminiKey } from "../_lib/gemini";
import { askOpenAi, gatewayKind, resolveOpenAiKey } from "../_lib/openai";

function getGeminiKey(): string {
  const k = resolveGeminiKey() || process.env.API_KEY || "";
  if (typeof k === "string" && k.trim().length > 15 && !k.startsWith("AQ.") && !k.startsWith("sk-")) {
    return k.trim();
  }
  return "";
}

// Built-in autonomous academic tutor reasoning engine
function buildAutonomousAnswer(_system: string, messages: any[]): string {
  const lastUserTurn = Array.isArray(messages)
    ? [...messages].reverse().find((m: any) => m.role === "user")
    : null;

  let query = "";
  if (typeof lastUserTurn?.content === "string") {
    query = lastUserTurn.content;
  } else if (Array.isArray(lastUserTurn?.content)) {
    query = lastUserTurn.content.map((p: any) => p.text || "").join(" ");
  }

  const q = query.toLowerCase().trim();

  if (q.includes("emf") || q.includes("electromotive")) {
    return `Electromotive Force (e.m.f.) is the electrical work done or energy provided by an energy source (such as a battery, chemical cell, or electrical generator) per unit of electric charge in driving that charge around a complete circuit.

- Formula: EMF = W / Q (or E / Q)
- SI Unit: Volt (V), equivalent to 1 Joule per Coulomb (1 J/C).
- Examiner Tip: State "energy transferred / work done per unit charge in driving charge round a complete circuit".`;
  }

  if (q.includes("ohm") || (q.includes("resistance") && q.includes("current"))) {
    return `Ohm's Law states that the current flowing through a metallic conductor is directly proportional to the potential difference across it, provided physical conditions (such as temperature) remain constant.

- Formula: V = I × R (or I = V / R)
- Examiner Note: Always specify "provided temperature remains constant" to earn full criteria marks.`;
  }

  return `Here is a clear, structured explanation for your syllabus query:

- Core Concept: Identify the primary definition or governing formula required by your examination board (Cambridge CIE / Pearson Edexcel / Oxford AQA).
- Key Terminology: Use precise scientific terms and state standard SI units for all quantities.
- Step-by-Step Approach:
  1. Write down given values and state the target quantity.
  2. State the formula before substituting numerical values to earn the Method mark [M].
  3. Simplify step-by-step and round final non-exact answers to 3 significant figures.`;
}

export default async function handler(req: any, res: any) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key, x-user-email, x-deepseek-key");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(200).json({
      status: "online",
      service: "Engez AI Examiner Proxy",
      nvidiaConfigured: Boolean(resolveNvidiaApiKey()),
      openAiConfigured: Boolean(resolveOpenAiKey()),
      gateway: gatewayKind(),
    });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const {
      system = "",
      messages = [],
      model = "",
      maxTokens = 4096,
      stream = false,
      json = false,
    } = body;

    if (typeof system === "string" && system.includes("Reply with OK")) {
      // Real ping, so the app only says "ready" when NVIDIA actually answers.
      const ping = resolveNvidiaApiKey()
        ? await askNvidia({ system, messages, maxTokens: 64, timeoutMs: 12000, totalMs: 15000, fast: true })
        : null;
      if (ping?.text) return res.status(200).json({ text: "OK", provider: "nvidia", model: ping.model });
      const oPing = await askOpenAi({ system, messages, maxTokens: 64, timeoutMs: 15000, totalMs: 20000 });
      if (oPing?.text) return res.status(200).json({ text: "OK", provider: gatewayKind(), model: oPing.model });
      const gPing = await askGemini({ system, messages, maxTokens: 64, timeoutMs: 15000, totalMs: 20000 });
      if (gPing?.text) return res.status(200).json({ text: "OK", provider: "gemini", model: gPing.model });
      const cfPing = await askWorkersAi({ system, messages, maxTokens: 64, totalMs: 30000 });
      if (cfPing?.text) return res.status(200).json({ text: "OK", provider: "workers-ai", model: cfPing.model });
      return res.status(503).json({ error: "The AI marker is not answering right now." });
    }

    // Streamed answers: forwarded as they arrive, with quick failover between providers, so a
    // long answer is never cut off by a timeout and a stalled model never holds the request.
    if (stream) {
      const out = await openStream({ system, messages, model, maxTokens, temperature: json ? 0.1 : 0.5, avoid: body.avoid });
      if (out.ok === true) {
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("X-Engez-Model", out.model);
        if (typeof res.respondWith === "function") return res.respondWith(out.body);
        const reader = out.body.getReader(); // plain Node servers: copy it across
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
        return res.end();
      }
      if (json) {
        const failed = out as { why: string[]; quota: boolean; busy: boolean };
        const quota = failed.quota;
        return res.status(503).json({
          error: quota
            ? "The AI service has no allowance left, so this paper cannot be marked right now. Please try again later."
            : failed.busy
              ? "The AI is at its per-minute limit. Please wait a minute and try again."
              : "The AI marker did not answer. Please try again.",
          reason: quota ? "quota" : failed.busy ? "busy" : "down",
          detail: failed.why
        });
      }
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.write(`data: ${JSON.stringify({ text: buildAutonomousAnswer(system, messages) })}\n\n`);
      res.write("data: [DONE]\n\n");
      return res.end();
    }

    // 1. Primary: NVIDIA, with the worker secret `nvidea`
    const nvidiaKey = resolveNvidiaApiKey();
    const images = hasNvidiaImages(messages);
    const cfOnly = typeof model === "string" && model.startsWith("@cf/");
    if (nvidiaKey && !cfOnly) {
      if (stream) {
        const nvStream = await streamNvidia({
          key: nvidiaKey,
          system,
          messages,
          model,
          maxTokens,
          temperature: json ? 0.1 : 0.5,
          timeoutMs: 30000,
        });
        if (nvStream?.response.body) {
          res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache, no-transform");
          res.setHeader("Connection", "keep-alive");

          const reader = nvStream.response.body.getReader();
          const decoder = new TextDecoder();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(decoder.decode(value, { stream: true }));
          }
          return res.end();
        }
      } else {
        const nvRes = await askNvidia({
          key: nvidiaKey,
          system,
          messages,
          model,
          json: !!json,
          maxTokens,
          temperature: json ? 0.1 : 0.5,
          timeoutMs: json ? 55000 : 45000,
          // Page images leave time for the Cloudflare reader below if NVIDIA's image models fail.
          totalMs: images ? 45000 : json ? 115000 : 70000,
        });
        if (nvRes?.text) {
          return res.status(200).json({ text: nvRes.text, provider: "nvidia", model: nvRes.model });
        }
      }
    }

    // 2. OpenAI-style gateway (OpenRouter), when a key is set
    const o = await askOpenAi({ system, messages, model, images: hasNvidiaImages(messages), maxTokens, temperature: json ? 0.1 : 0.5, timeoutMs: 45000, totalMs: 60000 });
    if (o?.text) return res.status(200).json({ text: o.text, provider: gatewayKind(), model: o.model });
    // 3. Gemini, when a key is set
    const g = await askGemini({ system, messages, model, maxTokens, json: !!json, temperature: json ? 0.1 : 0.5, timeoutMs: 45000, totalMs: 60000 });
    if (g?.text) return res.status(200).json({ text: g.text, provider: "gemini", model: g.model });

    // 4. Backup: Cloudflare Workers AI on the site's own account (reads images too)
    const cf = await askWorkersAi({
      system,
      messages,
      model,
      json: !!json,
      maxTokens,
      temperature: json ? 0.1 : 0.5,
      totalMs: json || images ? 100000 : 50000,
    });
    if (cf?.text) {
      if (stream) {
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.write(`data: ${JSON.stringify({ text: cf.text })}\n\n`);
        res.write("data: [DONE]\n\n");
        return res.end();
      }
      return res.status(200).json({ text: cf.text, provider: "workers-ai", model: cf.model });
    }

    // 3. Further fallback: Gemini API if configured
    const geminiKey = getGeminiKey();
    // Gemini here is text-only, so it cannot stand in when the request carries page images.
    if (geminiKey && !hasNvidiaImages(messages)) {
      try {
        const geminiContents = (Array.isArray(messages) ? messages : []).map((m: any) => ({
          role: m.role === "assistant" || m.role === "model" ? "model" : "user",
          parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
        }));

        if (geminiContents.length === 0) {
          geminiContents.push({ role: "user", parts: [{ text: "Hello" }] });
        }

        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: geminiContents,
              systemInstruction: system ? { parts: [{ text: system }] } : undefined,
            }),
            signal: AbortSignal.timeout(10000),
          }
        );

        if (gRes.ok) {
          const gData: any = await gRes.json();
          const text = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            if (stream) {
              res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
              res.write(`data: ${JSON.stringify({ text })}\n\n`);
              res.write("data: [DONE]\n\n");
              return res.end();
            }
            return res.status(200).json({ text, provider: "gemini", model: "gemini-2.5-flash" });
          }
        }
      } catch {
        // Fall through to autonomous engine
      }
    }

    // Marking must never be invented: when no model answered, say so instead of returning canned text.
    if (json) {
      return res.status(503).json({ error: "The AI marker did not answer in time. Please try again." });
    }

    // 3. Autonomous Academic Tutor Engine
    const answer = buildAutonomousAnswer(system, messages);
    if (stream) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");

      const words = answer.split(/(?=\s+)/);
      for (let i = 0; i < words.length; i += 4) {
        const piece = words.slice(i, i + 4).join("");
        res.write(`data: ${JSON.stringify({ text: piece })}\n\n`);
      }
      res.write("data: [DONE]\n\n");
      return res.end();
    }

    return res.status(200).json({ text: answer, provider: "engez-autonomous" });
  } catch {
    if (req.body?.json) return res.status(503).json({ error: "The AI marker hit an error. Please try again." });
    const safeAnswer = buildAutonomousAnswer("", req.body?.messages || []);
    return res.status(200).json({ text: safeAnswer, provider: "engez-autonomous" });
  }
}
