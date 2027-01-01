import { askNvidia, extractJsonFromText, resolveNvidiaApiKey } from "../_lib/nvidia";

export default async function handler(req: any, res: any) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-deepseek-key, x-user-email");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
  const title = String(body.title || "Academic Study Task").slice(0, 160);
  const subject = String(body.subject || "General").slice(0, 80);
  const priority = String(body.priority || "medium").slice(0, 20);
  const details = String(body.details || "").slice(0, 1000);

  const nvidiaKey = resolveNvidiaApiKey();
  if (nvidiaKey) {
    const nv = await askNvidia({
      key: nvidiaKey,
      json: true,
      maxTokens: 400,
      timeoutMs: 12000,
      fast: true,
      messages: [
        {
          role: "user",
          content: `Given this student study task:
Title: "${title}"
Subject: "${subject}"
Priority: "${priority}"
Details: "${details}"

Estimate study duration and difficulty. Return JSON only:
{"estimatedMinutes": number, "difficulty": "Easy"|"Medium"|"Hard", "studyTip": string, "breakdown": string}`,
        },
      ],
    });

    const parsed = nv?.text ? extractJsonFromText(nv.text) : null;
    if (parsed && typeof parsed.estimatedMinutes === "number") {
      return res.status(200).json({
        estimatedMinutes: Math.max(15, Math.min(180, Math.round(parsed.estimatedMinutes))),
        difficulty: parsed.difficulty || "Medium",
        studyTip: parsed.studyTip || "Start with the hardest questions first.",
        breakdown: parsed.breakdown || `Focused study block for "${title}".`,
        provider: "nvidia",
        model: nv?.model,
      });
    }
  }

  return res.status(200).json({
    estimatedMinutes: 45,
    difficulty: "Medium",
    studyTip: "Focus on core syllabus definitions and show full working steps.",
    breakdown: `Allocated 45 minutes of focused review for "${title}".`,
  });
}
