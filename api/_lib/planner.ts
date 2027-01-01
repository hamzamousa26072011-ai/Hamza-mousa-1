import { readDuration } from "../../src/lib/duration";
import { askNvidia, resolveNvidiaApiKey } from "./nvidia";

// Shared helpers for the Daily Planner endpoints (plan-tasks, planner-chat).
// They run inside the Cloudflare Worker, so they only use fetch and plain JS.

export type PlannerPriority = "high" | "medium" | "low";
export type PlannerSlot = "Morning" | "Afternoon" | "Evening";

export interface PlannedTask {
  id: string;
  title: string;
  priority: PlannerPriority;
  estimatedMinutes: number;
  timeSlot: PlannerSlot;
  completed: boolean;
  notes: string;
  actionSteps: string[];
  createdAt: string;
}

const PRIORITIES: PlannerPriority[] = ["high", "medium", "low"];
const SLOTS: PlannerSlot[] = ["Morning", "Afternoon", "Evening"];

export function parseBody(req: any): any {
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body || {};
}

export function setCors(res: any) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-deepseek-key, x-gemini-key, x-user-email");
}

const newId = (idx: number) => `task_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;

/** Turns whatever the model (or the local splitter) produced into a clean task. */
export function normaliseTask(item: any, idx: number): PlannedTask {
  const minutes = Math.round(Number(item?.estimatedMinutes));
  return {
    id: newId(idx),
    title: String(item?.title || `Task ${idx + 1}`).slice(0, 150),
    priority: PRIORITIES.includes(item?.priority) ? item.priority : "medium",
    estimatedMinutes: Number.isFinite(minutes) && minutes > 0 ? Math.min(minutes, 240) : 45,
    timeSlot: SLOTS.includes(item?.timeSlot) ? item.timeSlot : "Afternoon",
    completed: false,
    notes: String(item?.notes || "Stay focused for the whole block.").slice(0, 300),
    actionSteps:
      Array.isArray(item?.actionSteps) && item.actionSteps.length > 0
        ? item.actionSteps.slice(0, 4).map((s: any) => String(s).slice(0, 160))
        : ["Gather your notes and materials", "Work through the main questions", "Check your answers and note gaps"],
    createdAt: new Date().toISOString(),
  };
}

/** Rule-based planner used when no AI key is set or the AI call fails. */
export function planLocally(input: string): PlannedTask[] {
  const parts = input
    .split(/[\n,;]+|\band then\b|\bthen\b|\bafter that\b/gi)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
  const items = parts.length > 0 ? parts : [input.trim()];

  return items.slice(0, 12).map((item, idx) => {
    const lower = item.toLowerCase();
    let priority: PlannerPriority = "medium";
    // The length is stored separately, so it is dropped from the title ("20 minutes of vocab" -> "Vocab").
    const read = readDuration(item.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, ""));
    const explicit = read.minutes !== null;
    let estimatedMinutes = read.minutes ?? 45;
    const title = (read.title || item).replace(/^./, (c) => c.toUpperCase());

    if (/(exam|paper|test|urgent|deadline|mock|calculus)/.test(lower)) {
      priority = "high";
      if (!explicit) estimatedMinutes = 60;
    } else if (/(read|review|quick|organi[sz]e|vocab|flashcard)/.test(lower)) {
      priority = "low";
      if (!explicit) estimatedMinutes = 30;
    }

    const timeSlot: PlannerSlot = priority === "high" ? "Morning" : idx % 2 === 0 ? "Afternoon" : "Evening";
    return normaliseTask(
      {
        title,
        priority,
        estimatedMinutes,
        timeSlot,
        notes: "Start with the hardest part while your focus is fresh.",
      },
      idx
    );
  });
}

/** Short practical answers used when no AI key is set or the AI call fails. */
export function localCoachReply(lastUserText: string): string {
  const last = String(lastUserText || "").toLowerCase();
  if (/^(hi|hello|hey|salam|السلام)/.test(last)) {
    return "Salam. Tell me what you need to study today and I will help you order it into focused blocks.";
  }
  if (/(tired|overwhelm|stress|too much|behind)/.test(last)) {
    return "Cut the list down to the two tasks that matter most today and move the rest to tomorrow. Two finished blocks beat six half-started ones.";
  }
  if (/(how long|time|minutes|hours)/.test(last)) {
    return "Problem solving usually needs 45 to 75 minutes. Reading and flashcards fit into 20 to 30 minute blocks, so group those together.";
  }
  return "Pick the task that needs the most thinking and do it first, while your focus is fresh. Give it one block of 45 to 60 minutes, then move to lighter review work.";
}

/** Calls NVIDIA NIM (nvidea secret) first, then DeepSeek chat completions as fallback. Returns the message text, or null when it cannot answer. */
export async function askDeepSeek(opts: {
  key: string;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  json?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
  temperature?: number;
}): Promise<string | null> {
  // 1. Primary: NVIDIA NIM via server-side `nvidea` secret
  const nvidiaKey = resolveNvidiaApiKey();
  if (nvidiaKey) {
    const nv = await askNvidia({
      key: nvidiaKey,
      messages: opts.messages,
      json: opts.json,
      maxTokens: opts.maxTokens,
      timeoutMs: 20000,
      totalMs: 30000,
      fast: true,
      temperature: opts.temperature,
    });
    if (nv?.text) return nv.text;
  }

  // 2. Fallback: DeepSeek API if a DeepSeek key is present
  if (!opts.key) return null;
  try {
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.key}` },
      body: JSON.stringify({
        model: "deepseek-chat",
        messages: opts.messages,
        temperature: opts.temperature ?? 0.4,
        max_tokens: opts.maxTokens ?? 1500,
        ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 14000),
    });
    if (!response.ok) return null;
    const data: any = await response.json();
    const text = data?.choices?.[0]?.message?.content;
    return typeof text === "string" && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}
