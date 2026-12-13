import { askDeepSeek, localCoachReply, parseBody, setCors } from "../_lib/planner";

// POST /api/ai/planner-chat
// Short study-coach chat inside the Daily Planner. Falls back to a few practical
// canned answers when no AI key is set or the AI call fails.
export default async function handler(req: any, res: any) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });

  const body = parseBody(req);
  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (messages.length === 0) return res.status(400).json({ error: "messages is required." });

  const tasksSummary =
    typeof body.tasksSummary === "string" && body.tasksSummary.trim() ? body.tasksSummary.trim().slice(0, 2000) : "No tasks planned yet.";

  const turns: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of messages.slice(-10)) {
    const text = String(m?.content ?? m?.text ?? "").trim().slice(0, 1500);
    if (!text) continue;
    const role = m?.role === "user" ? "user" : "assistant";
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += `\n${text}`;
    else turns.push({ role, content: text });
  }
  while (turns.length > 0 && turns[0].role !== "user") turns.shift();
  if (turns.length === 0) turns.push({ role: "user", content: "Help me plan my study day." });

  const key = (req.headers["x-deepseek-key"] as string) || process.env.DEEPSEEK_API_KEY || "";
  const reply = await askDeepSeek({
    key,
    maxTokens: 600,
    temperature: 0.6,
    timeoutMs: 12000,
    messages: [
      {
        role: "system",
        content:
          "You are the study coach inside Engez Nafsak, a planner for students preparing for Cambridge, Edexcel and SAT exams. " +
          "Help the student plan and order their day, split big tasks into focused blocks of 45 to 60 minutes, and cope when they are tired or short on time. " +
          "Be warm, direct and practical. Use short paragraphs or a few plain bullets. No emoji. Do not mention the Pomodoro technique. " +
          `Today's plan:\n${tasksSummary}`,
      },
      ...turns,
    ],
  });
  if (reply) return res.status(200).json({ reply, source: "ai" });

  return res.status(200).json({ reply: localCoachReply(turns[turns.length - 1].content), source: "local" });
}
