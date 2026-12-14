import { NVIDIA_TEXT_MODELS, resolveNvidiaApiKey } from "./_lib/nvidia";

export default function handler(req: any, res: any) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key, x-user-email");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  const hasNvidiaKey = Boolean(resolveNvidiaApiKey());
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY);

  return res.status(200).json({
    status: "healthy",
    service: "Engez Academic Engine",
    dns: "engeznafsak.com",
    hasNvidiaKey,
    hasGeminiKey,
    hasDeepSeekKey: hasNvidiaKey || Boolean(process.env.DEEPSEEK_API_KEY),
    engine: hasNvidiaKey ? `NVIDIA NIM (${NVIDIA_TEXT_MODELS[0]})` : "Engez Academic Engine",
    model: NVIDIA_TEXT_MODELS[0],
    timestamp: new Date().toISOString(),
  });
}
