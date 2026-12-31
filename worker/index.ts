// Cloudflare Workers entry for engeznafsak.com.
// Static files (dist/) are served by Workers Assets; this Worker only runs for
// /api/* and /__/auth/*, reproducing the routing that vercel.json gave on Vercel.
import { runVercelHandler, type VercelHandler } from "./vercel-adapter";
import { aiGate } from "./aiGate";

import aiPlanTasks from "../api/ai/plan-tasks";
import aiPlannerChat from "../api/ai/planner-chat";
import aiTestKey from "../api/ai/test-key";
import aiTranscribe from "../api/ai/transcribe";
import authDnsStatus from "../api/auth/dns-status";
import deepseekStatus from "../api/deepseek/status";
import dnsStatus from "../api/dns/status";
import examinerLlm from "../api/examiner/llm";
import geminiChat from "../api/gemini/chat";
import geminiPrioritize from "../api/gemini/prioritize";
import health from "../api/health";
import apiIndex from "../api/index";
import scholarCorrectPaper from "../api/scholar/correct-paper";
import scholarGrade from "../api/scholar/grade";
import scholarParsePaper from "../api/scholar/parse-paper";

const FIREBASE_AUTH_ORIGIN = "https://engeznafsak-web.firebaseapp.com";

const exactRoutes: Record<string, VercelHandler> = {
  "/api/examiner/llm": examinerLlm,
  "/api/scholar/grade": scholarGrade,
  "/api/scholar/parse-paper": scholarParsePaper,
  "/api/scholar/correct-paper": scholarCorrectPaper,
  "/api/gemini/chat": geminiChat,
  "/api/gemini/prioritize": geminiPrioritize,
  "/api/health": health,
  "/api/auth/dns-status": authDnsStatus,
  "/api/dns/status": dnsStatus,
  "/api/deepseek/status": deepseekStatus,
  "/api/ai/test-key": aiTestKey,
  "/api/ai/plan-tasks": aiPlanTasks,
  "/api/ai/planner-chat": aiPlannerChat,
  "/api/ai/transcribe": aiTranscribe,
};

// Routes the app never serves from the Worker. They answer 404 so the page treats them as
// unavailable, instead of the catch-all handler returning a fake "online" 200 that looks like data.
const unavailable: VercelHandler = (_req, res) => res.status(404).json({ error: "Not found" });
const unavailablePrefixes = ["/api/ai/", "/api/user/", "/api/security/"];

function pickHandler(pathname: string): VercelHandler {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (exactRoutes[path]) return exactRoutes[path];
  if (path.startsWith("/api/examiner/")) return examinerLlm;
  if (unavailablePrefixes.some((p) => path.startsWith(p))) return unavailable;
  return apiIndex;
}

const API_NO_CACHE: Record<string, string> = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export default {
  async fetch(request: Request, env: any, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Firebase Auth helper pages (vercel.json rewrite /__/auth/* -> firebaseapp.com)
    if (url.pathname.startsWith("/__/auth/")) {
      return fetch(new Request(FIREBASE_AUTH_ORIGIN + url.pathname + url.search, request));
    }

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      // AI routes are for signed-in people only; paper marking is counted per day.
      const stopped = await aiGate(request, env, url.pathname);
      if (stopped) return stopped;
      const workerKey = env?.nvidea || env?.NVIDEA || env?.NVIDIA_API_KEY;
      if (typeof workerKey === "string" && workerKey.trim()) {
        (globalThis as any).__ENGEZ_NVIDEA_KEY = workerKey.trim();
      }
      if (env?.AI) (globalThis as any).__ENGEZ_AI = env.AI; // Cloudflare Workers AI binding
      const openAiKey = env?.chatgpt || env?.CHATGPT || env?.OPENAI_API_KEY;
      if (typeof openAiKey === "string" && openAiKey.trim()) (globalThis as any).__ENGEZ_OPENAI_KEY = openAiKey.trim();
      const openRouterKey = env?.openroute || env?.openrouter || env?.OPENROUTER_API_KEY;
      if (typeof openRouterKey === "string" && openRouterKey.trim()) (globalThis as any).__ENGEZ_OPENROUTER_KEY = openRouterKey.trim();
      const apinexKey = env?.apinex || env?.APINEX_API_KEY;
      if (typeof apinexKey === "string" && apinexKey.trim()) (globalThis as any).__ENGEZ_APINEX_KEY = apinexKey.trim();
      const geminiKey = env?.gemeni || env?.GEMENI || env?.gemini || env?.GEMINI_API_KEY;
      if (typeof geminiKey === "string" && geminiKey.trim()) (globalThis as any).__ENGEZ_GEMINI_KEY = geminiKey.trim();
      return runVercelHandler(pickHandler(url.pathname), request, ctx, API_NO_CACHE);
    }

    return env.ASSETS.fetch(request);
  },
};
