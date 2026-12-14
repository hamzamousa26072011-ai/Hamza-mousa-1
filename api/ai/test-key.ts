import { resolveNvidiaApiKey, testNvidiaKey } from "../_lib/nvidia";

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
      service: "nvidia",
      status: check.status,
      model: check.model,
      message: check.message,
      dns: "engeznafsak.com",
    });
  }

  return res.status(200).json({
    ok: false,
    service: "nvidia",
    status: 400,
    message: "NVIDIA API secret (nvidea) is not configured on the server yet.",
  });
}
