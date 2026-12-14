import { NVIDIA_TEXT_MODELS, resolveNvidiaApiKey, testNvidiaKey } from "../_lib/nvidia";

export default async function handler(req: any, res: any) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-deepseek-key, x-user-email");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  const nvidiaKey = resolveNvidiaApiKey();
  if (nvidiaKey) {
    const check = await testNvidiaKey(nvidiaKey);
    return res.status(200).json({
      ok: check.ok,
      status: check.status,
      message: check.message,
      engine: `NVIDIA NIM (${check.model || NVIDIA_TEXT_MODELS[0]})`,
      dns: "engeznafsak.com",
    });
  }

  return res.status(200).json({
    ok: false,
    status: 400,
    message: "NVIDIA API secret (nvidea) is not configured yet on the server.",
    engine: "Engez Academic Engine (Local Fallback)",
  });
}
