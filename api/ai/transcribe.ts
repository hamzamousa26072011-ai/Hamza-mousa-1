import { parseBody, setCors } from "../_lib/planner";

// POST /api/ai/transcribe
// Voice note to text for the Daily Planner. Uses Google Gemini when GEMINI_API_KEY is set.
// Without a key it answers 503 so the planner tells the student to type instead of
// inventing a transcript.
export default async function handler(req: any, res: any) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });

  const body = parseBody(req);
  const raw = body.audioBase64 || body.audioData;
  if (!raw || typeof raw !== "string") return res.status(400).json({ error: "audioBase64 is required." });

  const data = raw.replace(/^data:[^;]+;base64,/, "").trim();
  if (!data) return res.status(400).json({ error: "The recording is empty." });
  const mimeType = String(body.mimeType || "audio/webm").split(";")[0].trim() || "audio/webm";

  const key = (req.headers["x-gemini-key"] as string) || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  if (!key) {
    return res.status(503).json({ error: "Voice transcription is not available right now. Type your tasks instead." });
  }

  const prompt =
    "Transcribe the student's spoken audio. They are listing study tasks, subjects or activities. " +
    "Return only the words they said, one task per line when several are mentioned, with no quotes or commentary.";

  for (const model of ["gemini-2.5-flash", "gemini-2.0-flash"]) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ inlineData: { mimeType, data } }, { text: prompt }] }],
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) continue;
      const json: any = await response.json();
      const transcript = json?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("").trim();
      if (transcript) return res.status(200).json({ transcript, modelUsed: model });
    } catch {
      // try the next model
    }
  }

  return res.status(502).json({ error: "The transcription service did not answer. Type your tasks instead." });
}
