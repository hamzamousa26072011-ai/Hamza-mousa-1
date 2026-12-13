import { askDeepSeek, normaliseTask, parseBody, planLocally, setCors } from "../_lib/planner";

// POST /api/ai/plan-tasks
// Turns a typed or spoken list of study tasks into scheduled planner tasks.
// Uses DeepSeek when a key is configured, and a rule-based splitter otherwise,
// so the planner always answers with a usable list.
export default async function handler(req: any, res: any) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });

  const body = parseBody(req);
  const raw = typeof body.input === "string" && body.input.trim() ? body.input : typeof body.text === "string" ? body.text : "";
  const input = raw.trim().slice(0, 3000);
  if (!input) return res.status(400).json({ error: "Task description is required." });

  const existing = Array.isArray(body.currentTasks)
    ? body.currentTasks.map((t: any) => String(t?.title || "")).filter(Boolean).slice(0, 30)
    : [];

  const key = (req.headers["x-deepseek-key"] as string) || process.env.DEEPSEEK_API_KEY || "";

  const text = await askDeepSeek({
    key,
    json: true,
    maxTokens: 1800,
    messages: [
      {
        role: "system",
        content:
          "You are a study planner for high school students preparing for exams. " +
          "Reply with JSON only, in the form {\"tasks\":[{\"title\":string,\"priority\":\"high\"|\"medium\"|\"low\"," +
          "\"estimatedMinutes\":integer,\"timeSlot\":\"Morning\"|\"Afternoon\"|\"Evening\",\"notes\":string,\"actionSteps\":[string,string,string]}]}. " +
          "Split the student's input into separate concrete tasks. Use realistic durations (20 to 90 minutes). " +
          "Put demanding or urgent tasks in the Morning or Afternoon. Keep each note to one practical tip.",
      },
      {
        role: "user",
        content: `Tasks to plan for today:\n${input}\n\nAlready on the plan (do not repeat): ${existing.length ? JSON.stringify(existing) : "nothing"}`,
      },
    ],
  });

  if (text) {
    try {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed?.tasks;
      if (Array.isArray(list) && list.length > 0) {
        return res.status(200).json({ tasks: list.slice(0, 12).map(normaliseTask), source: "ai" });
      }
    } catch {
      // fall through to the local planner
    }
  }

  return res.status(200).json({ tasks: planLocally(input), source: "local" });
}
