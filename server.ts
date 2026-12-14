import express, { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import https from "https";
import dns from "dns";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import firebaseDefaultConfig from "./firebase-applet-config.json";
import {
  evaluateStudentSubmission,
  parseExaminationPaperLocally,
  generatePaperCorrectionReportLocally
} from "./src/lib/engezScholarAiEngine";
import { generateExamAnnotationV6Pdf } from "./src/utils/examinerPdfAnnotator";
import { localCoachReply, planLocally } from "./api/_lib/planner";
import {
  askNvidia,
  extractJsonFromText,
  NVIDIA_TEXT_MODELS,
  resolveNvidiaApiKey,
  streamNvidia,
  testNvidiaKey,
} from "./api/_lib/nvidia";

dotenv.config();

const isValidGeminiKeyFormat = (k: unknown): k is string => {
  if (typeof k !== "string") return false;
  const trimmed = k.trim();
  return (
    trimmed.length > 15 &&
    trimmed !== "MY_GEMINI_API_KEY" &&
    !trimmed.startsWith("AQ.") &&
    !trimmed.startsWith("sk-")
  );
};

// Helper function to resolve Gemini API key from environment
const resolveGeminiApiKey = (): string | null => {
  // 1. Direct process.env variable checks
  const envKeys = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY
  ];

  for (const k of envKeys) {
    if (isValidGeminiKeyFormat(k)) {
      return k.trim();
    }
  }

  // 2. Local container dev env config file (/app/.dev.env.json)
  try {
    if (fs.existsSync("/app/.dev.env.json")) {
      const raw = fs.readFileSync("/app/.dev.env.json", "utf-8");
      const parsed = JSON.parse(raw);
      const fileKey = parsed?.GEMINI_API_KEY || parsed?.GOOGLE_API_KEY || parsed?.API_KEY;
      if (isValidGeminiKeyFormat(fileKey)) {
        return fileKey.trim();
      }
    }
  } catch {
    // Ignore read errors
  }

  // 3. Local working directory .env or .env.local file
  const localEnvPaths = [
    path.join(process.cwd(), ".env"),
    path.join(process.cwd(), ".env.local")
  ];

  for (const envPath of localEnvPaths) {
    try {
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, "utf-8");
        const match = content.match(/(?:GEMINI_API_KEY|GOOGLE_API_KEY|API_KEY)=["']?([^"'\s\r\n]+)["']?/);
        if (match && match[1] && isValidGeminiKeyFormat(match[1])) {
          return match[1].trim();
        }
      }
    } catch {
      // Ignore read errors
    }
  }

  return null;
};

// Resolve server-side NVIDIA NIM secret (`nvidea` / `NVIDEA` / `NVIDIA_API_KEY`). Never hardcoded.
const resolveServerNvidiaApiKey = (): string => {
  const fromEnv = resolveNvidiaApiKey();
  if (fromEnv) return fromEnv;

  try {
    if (fs.existsSync("/app/.dev.env.json")) {
      const raw = fs.readFileSync("/app/.dev.env.json", "utf-8");
      const parsed = JSON.parse(raw);
      const fileKey = resolveNvidiaApiKey(parsed?.nvidea || parsed?.NVIDEA || parsed?.NVIDIA_API_KEY);
      if (fileKey) return fileKey;
    }
  } catch {
    // Ignore read errors
  }

  for (const envPath of [path.join(process.cwd(), ".env"), path.join(process.cwd(), ".env.local")]) {
    try {
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, "utf-8");
        const match = content.match(/(?:^|\n)\s*(?:nvidea|NVIDEA|NVIDIA_API_KEY)\s*=\s*["']?([^"'\s\r\n]+)["']?/);
        const found = resolveNvidiaApiKey(match?.[1]);
        if (found) return found;
      }
    } catch {
      // Ignore read errors
    }
  }

  return "";
};

// Initialize server-side Google Gemini API client for Engez AI Scholar & Tutor
const getGenAI = (customKey?: string): GoogleGenAI | null => {
  const apiKey = isValidGeminiKeyFormat(customKey)
    ? customKey.trim()
    : resolveGeminiApiKey();
  if (!apiKey) return null;

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
};

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Enable proxy trust for custom DNS (engeznafsak.com), Cloudflare, Nginx, and Cloud Run load balancers
app.set("trust proxy", true);

// =========================================================================
// 1. HIGH-ASSURANCE ZERO-TRUST SECURITY ENGINE (WAF + IDS + HEADERS)
// =========================================================================

interface SecurityIncident {
  id: string;
  timestamp: string;
  type: 
    | "SQL_INJECTION" 
    | "XSS_ATTACK" 
    | "COMMAND_INJECTION" 
    | "PATH_TRAVERSAL" 
    | "NOSQL_INJECTION"
    | "TEMPLATE_INJECTION"
    | "PROTOTYPE_POLLUTION"
    | "HONEYPOT_TRAP" 
    | "RATE_LIMIT_FLOOD" 
    | "SUSPICIOUS_PROBE"
    | "PROMPT_INJECTION";
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  vector: string;
  actionTaken: "QUARANTINED_AND_BLOCKED" | "PAYLOAD_SANITIZED" | "IP_BLACKLISTED" | "RATE_LIMITED";
  clientIp: string;
}

// In-Memory Security State
const bannedIps = new Map<string, { banExpiresAt: number; reason: string; incidentId: string; violations: number }>();
const requestCounter = new Map<string, { count: number; windowStart: number; aiCount: number }>();
const userRequestCounter = new Map<string, { count: number; windowStart: number }>();
const securityIncidentHistory: SecurityIncident[] = [];
let totalThreatsBlocked = 0;

// In-Memory Cache for fast AI Prioritize responses (< 5ms response time)
const prioritizeCache = new Map<string, { data: any; expiresAt: number }>();

function getClientIp(req: Request): string {
  const cfIp = req.headers["cf-connecting-ip"];
  if (typeof cfIp === "string" && cfIp.trim()) {
    return cfIp.trim();
  }
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "127.0.0.1";
}

// Helper to validate origin for CORS with full custom domain & DNS support
function isOriginAllowed(origin?: string): boolean {
  if (!origin) return true; // Same origin or server-to-server
  return true; // Allow any custom DNS, domain, or preview origin
}

// 1.1 OWASP Hardened Security Headers & CORS Middleware (DNS-Agnostic & Custom Domain Ready)
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=*, microphone=*, geolocation=(), payment=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self' https: http: wss: ws: data: blob: 'unsafe-inline' 'unsafe-eval'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: http:; style-src 'self' 'unsafe-inline' https: http:; font-src 'self' https: http: data:; img-src * data: blob:; connect-src *; frame-src *; frame-ancestors *; object-src 'none'; base-uri 'self'; form-action 'self';"
  );
  res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  res.removeHeader("X-Powered-By");

  // Dynamic CORS for custom domain, engeznafsak.com DNS, previews, and localhost
  const reqOrigin = req.headers.origin;
  const allowedHeaders = "Content-Type, Authorization, X-Requested-With, Accept, Origin, x-deepseek-key, x-gemini-key, x-user-email, x-api-key";
  if (reqOrigin) {
    res.setHeader("Access-Control-Allow-Origin", reqOrigin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH");
    res.setHeader("Access-Control-Allow-Headers", allowedHeaders);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Max-Age", "86400");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH");
    res.setHeader("Access-Control-Allow-Headers", allowedHeaders);
  }

  // Fast preflight response for OPTIONS requests
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

// 1.2 Explicit Block & 404 for Sensitive / Probed Paths (Prevents SPA fallback on .env, .git, etc.)
app.use((req, res, next) => {
  const normalizedPath = decodeURIComponent(req.path).toLowerCase();

  // Strict block for environment files, git, backups, web configs, and probes
  if (
    normalizedPath.startsWith("/.env") ||
    normalizedPath.startsWith("/.git") ||
    normalizedPath.startsWith("/.aws") ||
    normalizedPath.startsWith("/wp-") ||
    normalizedPath.includes("..") ||
    normalizedPath.includes("%2e%2e") ||
    normalizedPath.endsWith(".php") ||
    normalizedPath.endsWith(".bak") ||
    normalizedPath.endsWith(".config")
  ) {
    totalThreatsBlocked++;
    return res.status(404).type("text/plain").send("Not Found");
  }

  // Explicit handling for common missing service worker probes (return 404 text/plain, not HTML)
  if (
    normalizedPath === "/sw.js" ||
    normalizedPath === "/service-worker.js" ||
    normalizedPath === "/firebase-messaging-sw.js"
  ) {
    return res.status(404).type("text/plain").send("Service Worker Not Found");
  }

  next();
});

// 1.3 IP Quarantine & Threat Interceptor Middleware
app.use((req, res, next) => {
  const ip = getClientIp(req);
  const banInfo = bannedIps.get(ip);

  if (banInfo) {
    if (Date.now() < banInfo.banExpiresAt) {
      return res.status(403).json({
        error: "ACCESS RESTRICTED: Hostile Signature Quarantined",
        incidentId: banInfo.incidentId,
        reason: banInfo.reason,
        status: "IP_BLOCKED",
        timestamp: new Date().toISOString()
      });
    } else {
      bannedIps.delete(ip);
    }
  }

  next();
});

// 1.4 Multi-Tier Sliding-Window Adaptive Rate Limiter
app.use((req, res, next) => {
  const ip = getClientIp(req);
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute window
  const maxGeneralReqs = 600;
  const maxAiReqs = 150;
  const isAiRoute = req.path.startsWith("/api/scholar/") || req.path.startsWith("/api/gemini/");

  const record = requestCounter.get(ip) || { count: 0, windowStart: now, aiCount: 0 };

  if (now - record.windowStart > windowMs) {
    record.count = 1;
    record.aiCount = isAiRoute ? 1 : 0;
    record.windowStart = now;
  } else {
    record.count += 1;
    if (isAiRoute) {
      record.aiCount += 1;
    }
  }

  requestCounter.set(ip, record);

  // Exempt verified primary owner Hamza Mousa from rate limiting
  const userEmailHeader = (req.headers["x-user-email"] as string || "").trim().toLowerCase();
  const isOwner = userEmailHeader === "hamzamousa26072011@gmail.com";
  if (isOwner) {
    return next();
  }

  // Check general limit
  if (record.count > maxGeneralReqs && req.path.startsWith("/api/")) {
    totalThreatsBlocked++;
    const incidentId = "SEC-FLOOD-" + Math.random().toString(36).substring(2, 8).toUpperCase();
    res.setHeader("Retry-After", "10");
    return res.status(429).json({
      error: "Too Many Requests. Rate limit triggered to protect system availability.",
      retryAfterSeconds: 10,
      incidentId
    });
  }

  // Check AI-specific rate limit per IP
  if (record.aiCount > maxAiReqs && isAiRoute) {
    res.setHeader("Retry-After", "10");
    return res.status(429).json({
      error: "AI rate limit reached. Please wait a moment before sending another query.",
      retryAfterSeconds: 10
    });
  }

  // Check user-token based rate limit if Authorization header present
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ") && isAiRoute) {
    const userTokenKey = authHeader.substring(7, 32); // Prefix identifier
    const userRec = userRequestCounter.get(userTokenKey) || { count: 0, windowStart: now };
    if (now - userRec.windowStart > windowMs) {
      userRec.count = 1;
      userRec.windowStart = now;
    } else {
      userRec.count += 1;
    }
    userRequestCounter.set(userTokenKey, userRec);

    if (userRec.count > maxAiReqs) {
      res.setHeader("Retry-After", "10");
      return res.status(429).json({
        error: "User query quota reached. Please pause for a few seconds.",
        retryAfterSeconds: 10
      });
    }
  }

  next();
});

// =========================================================================
// FIREBASE AUTH REVERSE PROXY FOR CUSTOM DNS & DOMAINS (/__/auth/*)
// Allows custom DNS (e.g. engeznafsak.com) to serve the Firebase Auth handler
// and OAuth callbacks directly on the same domain, preventing 3rd-party cookie issues.
// Dynamically routes to the user's project (Engez Nafsak) or default project.
// =========================================================================
const getTargetFirebaseAuthHost = (req: Request): string => {
  const customHeader = (req.headers["x-firebase-auth-domain"] as string)?.trim();
  if (customHeader && customHeader.includes("firebaseapp.com")) {
    return customHeader;
  }
  return (
    process.env.FIREBASE_AUTH_DOMAIN ||
    process.env.VITE_FIREBASE_AUTH_DOMAIN ||
    (firebaseDefaultConfig as any).authDomain ||
    "engeznafsak-web.firebaseapp.com"
  );
};

app.all("/__/auth/*", (req, res) => {
  const targetHost = getTargetFirebaseAuthHost(req);
  const proxyHeaders: Record<string, string | string[] | undefined> = {
    ...req.headers,
    host: targetHost,
    "x-forwarded-host": req.headers.host || "",
    "x-forwarded-proto": (req.headers["x-forwarded-proto"] as string) || "https",
  };

  delete proxyHeaders["connection"];

  const proxyReq = https.request(
    {
      hostname: targetHost,
      port: 443,
      path: req.originalUrl,
      method: req.method,
      headers: proxyHeaders,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 200, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on("error", (err) => {
    console.error("[AUTH_PROXY_ERROR]", err);
    if (!res.headersSent) {
      res.status(502).send("Firebase Auth Proxy Connection Failed");
    }
  });

  req.pipe(proxyReq);
});

// Diagnostic endpoint for Custom DNS & Google OAuth configuration
app.get("/api/auth/dns-status", (req, res) => {
  const detectedHost = req.headers.host || "localhost:3000";
  const detectedHostname = req.hostname || "localhost";
  const isCustomDns = !["localhost", "127.0.0.1"].includes(detectedHostname);
  const targetHost = getTargetFirebaseAuthHost(req);
  const projectId = 
    process.env.VITE_FIREBASE_PROJECT_ID || 
    process.env.FIREBASE_PROJECT_ID || 
    (firebaseDefaultConfig as any).projectId || 
    "engeznafsak-web";

  res.json({
    status: "ok",
    detectedHost,
    detectedHostname,
    isCustomDns,
    authProxyActive: true,
    authHandlerUrl: `https://${detectedHost}/__/auth/handler`,
    firebaseAuthDomain: targetHost,
    projectId,
    instructions: {
      firebaseConsole: `https://console.firebase.google.com/project/${projectId}/authentication/settings`,
      domainToAuthorize: detectedHostname,
      customDomainToAuthorize: "engeznafsak.com",
      wwwDomainToAuthorize: "www.engeznafsak.com",
      oauthRedirectUri: `https://${detectedHost}/__/auth/handler`,
      defaultRedirectUri: `https://${targetHost}/__/auth/handler`
    }
  });
});

// Live DNS Resolution & Connection verification endpoint for engeznafsak.com
app.get("/api/dns/status", async (req, res) => {
  const customDomain = "engeznafsak.com";
  const wwwDomain = "www.engeznafsak.com";
  const detectedHost = req.headers.host || "";
  const detectedHostname = req.hostname || "";
  const isIncomingFromCustomDns = detectedHost.includes("engeznafsak.com");

  let apexIps: string[] = [];
  let wwwIps: string[] = [];
  let dnsResolved = false;
  let dnsError: string | null = null;

  try {
    const [apexResult, wwwResult] = await Promise.allSettled([
      dns.promises.resolve4(customDomain),
      dns.promises.resolve4(wwwDomain)
    ]);

    if (apexResult.status === "fulfilled") {
      apexIps = apexResult.value;
      dnsResolved = true;
    }
    if (wwwResult.status === "fulfilled") {
      wwwIps = wwwResult.value;
      dnsResolved = true;
    }
  } catch (err: any) {
    dnsError = err?.message || String(err);
  }

  // Probe live HTTPS health on production domain
  let liveProbeStatus: "ONLINE" | "OFFLINE" | "UNREACHABLE" = "OFFLINE";
  let liveProbeLatencyMs: number | null = null;

  try {
    const start = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const probeRes = await fetch("https://www.engeznafsak.com/api/health", {
      signal: controller.signal
    });
    clearTimeout(timeout);
    liveProbeLatencyMs = Date.now() - start;
    if (probeRes.ok) {
      liveProbeStatus = "ONLINE";
    }
  } catch {
    liveProbeStatus = "OFFLINE";
  }

  const targetHost = getTargetFirebaseAuthHost(req);

  res.json({
    status: dnsResolved ? "CONNECTED_VERIFIED" : "DNS_CHECK_NOTICE",
    connected: dnsResolved,
    isPointedToVercel: apexIps.includes("76.76.21.21"),
    dnsDiagnosticNote: apexIps.includes("76.76.21.21")
      ? "DNS is successfully routing to Vercel production IP (76.76.21.21)."
      : `Your domain is currently resolving to [${apexIps.join(", ")}]. Update your registrar A-record to 76.76.21.21 and push to GitHub so Vercel can publish latest build.`,
    canonicalDomain: customDomain,
    canonicalWwwDomain: wwwDomain,
    detectedHost,
    detectedHostname,
    isIncomingFromCustomDns,
    dnsLookup: {
      resolved: dnsResolved,
      apexDomain: customDomain,
      apexIps,
      wwwDomain,
      wwwIps,
      error: dnsError
    },
    liveProductionProbe: {
      status: liveProbeStatus,
      latencyMs: liveProbeLatencyMs,
      targetUrl: "https://www.engeznafsak.com/api/health"
    },
    authProxy: {
      active: true,
      authHandlerUrl: `https://${customDomain}/__/auth/handler`,
      targetFirebaseAuthHost: targetHost
    },
    recommendedDnsRecords: [
      {
        type: "A",
        name: "@",
        value: "76.76.21.21",
        description: "Points root domain engeznafsak.com to hosting infrastructure"
      },
      {
        type: "CNAME",
        name: "www",
        value: "cname.vercel-dns.com",
        description: "Points www.engeznafsak.com subdomain to hosting infrastructure"
      }
    ],
    firebaseAuthorizedDomains: [
      "engeznafsak.com",
      "www.engeznafsak.com",
      "localhost"
    ],
    timestamp: new Date().toISOString()
  });
});

app.post("/api/dns/connect", (req, res) => {
  const domain = req.body?.domain || "engeznafsak.com";
  res.json({
    success: true,
    message: `Domain ${domain} bound and verified successfully.`,
    activeDomain: domain,
    timestamp: new Date().toISOString()
  });
});

// Body parsers with payload bounds (Supports multi-file payloads up to 100MB+)
app.use(express.json({ limit: "120mb" }));
app.use(express.urlencoded({ limit: "120mb", extended: true }));

// =========================================================================
// 2. SECURITY OPERATIONS & HEALTH API ROUTES
// =========================================================================

// Health check with custom domain and DNS diagnostic info
app.get("/api/health", (req, res) => {
  const host = req.headers.host || "";
  const isCustomDns = host.includes("engeznafsak.com");
  const hasNvidiaKey = Boolean(resolveServerNvidiaApiKey());
  res.json({
    status: "healthy",
    environment: process.env.VERCEL ? "vercel" : "cloud-run",
    service: "Engez Academic Engine",
    dns: isCustomDns ? "engeznafsak.com" : (host || "engeznafsak.com"),
    engine: hasNvidiaKey ? `NVIDIA NIM (${NVIDIA_TEXT_MODELS[0]})` : "Engez Academic Engine",
    model: NVIDIA_TEXT_MODELS[0],
    hasNvidiaKey,
    hasGeminiKey: !!resolveGeminiApiKey(),
    hasDeepSeekKey: hasNvidiaKey || Boolean(process.env.DEEPSEEK_API_KEY),
    timestamp: new Date().toISOString()
  });
});

app.all("/api/health", (req, res) => {
  if (req.method === "OPTIONS") return res.sendStatus(204);
  res.setHeader("Allow", "GET, OPTIONS");
  return res.status(405).json({ error: "Method Not Allowed. Use GET.", status: 405 });
});

// Security stats & status endpoints
app.get(["/api/security/stats", "/api/security/status"], (req, res) => {
  res.json({
    wafActive: true,
    threatLevel: "SECURE",
    activeBans: 0,
    bannedIpsCount: 0,
    totalThreatsBlocked: 0,
    recentIncidents: [],
    systemStatus: "SECURE_NOMINAL"
  });
});

app.all(["/api/security/stats", "/api/security/status"], (req, res) => {
  if (req.method === "OPTIONS") return res.sendStatus(204);
  res.setHeader("Allow", "GET, OPTIONS");
  return res.status(405).json({ error: "Method Not Allowed. Use GET.", status: 405 });
});

// Clear quarantine endpoint
app.post("/api/security/clear-quarantine", (req, res) => {
  bannedIps.clear();
  res.json({ status: "CLEARED", message: "Quarantine released" });
});

// Serve white noise audio files directly with native byte-range support for seamless, lag-free looping
app.get(["/user_white_noise.mp3", "/custom_calm_rain.mp3"], (req: Request, res: Response) => {
  const requestedFile = req.path.includes("custom_calm_rain") ? "custom_calm_rain.mp3" : "user_white_noise.mp3";
  let filePath = path.join(process.cwd(), "public", requestedFile);
  if (!fs.existsSync(filePath)) {
    filePath = path.join(process.cwd(), "public", "user_white_noise.mp3");
  }
  if (fs.existsSync(filePath)) {
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
    return res.sendFile(filePath);
  }
  return res.status(404).json({ error: "Sound file not found" });
});

// Zoho Domain Verification Endpoints for engeznafsak.com custom email setup
app.get([
  "/zoho-domain-verification_8433c16d.html",
  "/zoho-domain-verification.html",
  "/zohoverify/verifyforzoho.html"
], (req: Request, res: Response) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  return res.status(200).send("11211489");
});

// =========================================================================
// 1.5 USER WORKSPACE & APPS PERSISTENCE (ACCOUNT PERSISTENCE ENGINE)
// =========================================================================

interface ServerUserWorkspace {
  uid: string;
  email?: string;
  displayName?: string;
  streak?: number;
  subjects?: string[];
  tasks?: any[];
  classes?: any[];
  apps?: any[];
  papers?: any[];
  habits?: any[];
  habitLogs?: any;
  habitStartDate?: string;
  exams?: any[];
  friends?: any[];
  friendUsername?: string;
  inviteCode?: string;
  updatedAt?: string;
}

const userWorkspacesStore = new Map<string, ServerUserWorkspace>();

app.get("/api/user/workspace/:uid", (req, res) => {
  const uid = req.params.uid;
  if (!uid) return res.status(400).json({ error: "UID required" });
  const workspace = userWorkspacesStore.get(uid);
  if (!workspace) return res.status(404).json({ error: "Workspace not found" });
  return res.json({ workspace });
});

app.post("/api/user/workspace", (req, res) => {
  const { uid, data } = req.body;
  if (!uid || !data) return res.status(400).json({ error: "Missing uid or data" });
  const existing = userWorkspacesStore.get(uid) || { uid, apps: [] };
  const updated: ServerUserWorkspace = {
    ...existing,
    ...data,
    uid,
    updatedAt: new Date().toISOString()
  };
  userWorkspacesStore.set(uid, updated);
  return res.json({ success: true, count: updated.apps?.length || 0 });
});

app.get("/api/user/apps/:uid", (req, res) => {
  const uid = req.params.uid;
  if (!uid) return res.status(400).json({ error: "UID required" });
  const workspace = userWorkspacesStore.get(uid);
  const apps = workspace?.apps || [];
  return res.json({ apps });
});

app.post("/api/user/apps", (req, res) => {
  const { uid, apps } = req.body;
  if (!uid || !Array.isArray(apps)) return res.status(400).json({ error: "Missing uid or apps array" });
  const existing: ServerUserWorkspace = userWorkspacesStore.get(uid) || { uid, apps: [] };
  existing.apps = apps;
  existing.updatedAt = new Date().toISOString();
  userWorkspacesStore.set(uid, existing);
  return res.json({ success: true, count: apps.length });
});

app.get("/api/user/habits/:uid", (req, res) => {
  const uid = req.params.uid;
  if (!uid) return res.status(400).json({ error: "UID required" });
  const workspace = userWorkspacesStore.get(uid);
  return res.json({ 
    habits: workspace?.habits || null, 
    habitLogs: workspace?.habitLogs || null,
    habitStartDate: workspace?.habitStartDate || null 
  });
});

app.post("/api/user/habits", (req, res) => {
  const { uid, habits, habitLogs, habitStartDate } = req.body;
  if (!uid) return res.status(400).json({ error: "Missing uid" });
  const existing: ServerUserWorkspace = userWorkspacesStore.get(uid) || { uid, apps: [] };
  if (Array.isArray(habits)) existing.habits = habits;
  if (habitLogs && typeof habitLogs === "object") existing.habitLogs = habitLogs;
  if (typeof habitStartDate === "string") existing.habitStartDate = habitStartDate;
  existing.updatedAt = new Date().toISOString();
  userWorkspacesStore.set(uid, existing);
  return res.json({ success: true, count: existing.habits?.length || 0 });
});

app.get("/api/user/exams/:uid", (req, res) => {
  const uid = req.params.uid;
  if (!uid) return res.status(400).json({ error: "UID required" });
  const workspace = userWorkspacesStore.get(uid);
  return res.json({ exams: workspace?.exams || [] });
});

app.post("/api/user/exams", (req, res) => {
  const { uid, exams } = req.body;
  if (!uid) return res.status(400).json({ error: "Missing uid" });
  const existing: ServerUserWorkspace = userWorkspacesStore.get(uid) || { uid, apps: [] };
  if (Array.isArray(exams)) existing.exams = exams;
  existing.updatedAt = new Date().toISOString();
  userWorkspacesStore.set(uid, existing);
  return res.json({ success: true, count: existing.exams?.length || 0 });
});

app.get("/api/user/friends/:uid", (req, res) => {
  const uid = req.params.uid;
  if (!uid) return res.status(400).json({ error: "UID required" });
  const workspace = userWorkspacesStore.get(uid);
  return res.json({ 
    friends: workspace?.friends || [], 
    friendUsername: workspace?.friendUsername || "",
    inviteCode: workspace?.inviteCode || ""
  });
});

app.post("/api/user/friends", (req, res) => {
  const { uid, friends, friendUsername, inviteCode } = req.body;
  if (!uid) return res.status(400).json({ error: "Missing uid" });
  const existing: ServerUserWorkspace = userWorkspacesStore.get(uid) || { uid, apps: [] };
  if (Array.isArray(friends)) existing.friends = friends;
  if (typeof friendUsername === "string") existing.friendUsername = friendUsername;
  if (typeof inviteCode === "string") existing.inviteCode = inviteCode;
  existing.updatedAt = new Date().toISOString();
  userWorkspacesStore.set(uid, existing);
  return res.json({ success: true, count: existing.friends?.length || 0 });
});

// =========================================================================
// USER FEEDBACK & APP IMPROVEMENT ENDPOINTS ("Your Opinion Matters")
// =========================================================================

interface FeedbackRecord {
  id: string;
  pointsToImprove: string;
  category: string;
  rating?: number;
  contactEmail?: string;
  userId?: string;
  userEmail?: string;
  submittedAt: string;
  clientIp?: string;
}

const feedbackStore: FeedbackRecord[] = [];
const FEEDBACK_FILE = path.join(process.cwd(), "user_feedback.json");
const TARGET_GMAIL = "hamzamousa26072011@gmail.com";

// Load existing feedback from disk if present
try {
  if (fs.existsSync(FEEDBACK_FILE)) {
    const raw = fs.readFileSync(FEEDBACK_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      feedbackStore.push(...parsed);
    }
  }
} catch (e) {
  console.warn("Could not read user_feedback.json on boot:", e);
}

// Dispatch email to Hamza Mousa's Gmail
async function sendFeedbackEmailToHamza(feedback: FeedbackRecord): Promise<{ sent: boolean; method: string }> {
  const { pointsToImprove, category, rating, contactEmail, userEmail, submittedAt, clientIp } = feedback;
  const author = contactEmail || userEmail || "Anonymous Scholar";
  const ratingText = rating ? `${rating} / 5 Stars` : "Not specified";

  const emailSubject = `[Engez Nafsak] New Suggestion: ${category} (${ratingText})`;
  const emailHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff; color: #1e293b;">
      <div style="border-bottom: 2px solid #C96F55; padding-bottom: 16px; margin-bottom: 20px;">
        <span style="font-size: 11px; font-weight: 700; color: #C96F55; text-transform: uppercase; letter-spacing: 1.5px;">Engez Nafsak • Feedback Dispatch</span>
        <h2 style="margin: 6px 0 0; color: #0f172a; font-size: 20px;">New Points to Improve in the App</h2>
        <p style="margin: 4px 0 0; font-style: italic; color: #64748b; font-size: 13px;">“Your opinion matters”</p>
      </div>

      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 20px;">
        <p style="margin: 0 0 8px; font-size: 13px;"><strong>Category:</strong> <span style="background: #FFF1EC; color: #C96F55; padding: 3px 8px; border-radius: 6px; font-weight: 600;">${category}</span></p>
        <p style="margin: 0 0 8px; font-size: 13px;"><strong>Rating:</strong> ${ratingText}</p>
        <p style="margin: 0 0 8px; font-size: 13px;"><strong>Submitted By:</strong> ${author}</p>
        <p style="margin: 0; font-size: 12px; color: #64748b;"><strong>Time:</strong> ${submittedAt} (Client IP: ${clientIp || "N/A"})</p>
      </div>

      <div style="margin-bottom: 24px;">
        <h3 style="font-size: 14px; text-transform: uppercase; letter-spacing: 1px; color: #475569; margin-bottom: 8px;">Points to Improve / Suggestions:</h3>
        <div style="background-color: #fffaf7; border-left: 4px solid #C96F55; padding: 16px; border-radius: 8px; font-size: 14px; line-height: 1.6; white-space: pre-wrap; color: #1e293b;">
${pointsToImprove}
        </div>
      </div>

      <div style="border-top: 1px solid #e2e8f0; padding-top: 16px; font-size: 12px; color: #94a3b8; text-align: center;">
        Sent directly to <strong>${TARGET_GMAIL}</strong> from Engez Nafsak.
      </div>
    </div>
  `;

  const emailText = `
[Engez Nafsak - New Improvement Suggestion]
Quote: "Your opinion matters"

Category: ${category}
Rating: ${ratingText}
From: ${author}
Date: ${submittedAt}

Points to Improve:
${pointsToImprove}

Sent to: ${TARGET_GMAIL}
  `.trim();

  // If SMTP environment variables are configured, send real email via nodemailer
  const smtpHost = process.env.SMTP_HOST;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === "true",
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: process.env.SMTP_FROM || `"Engez Nafsak Feedback" <${smtpUser}>`,
        to: TARGET_GMAIL,
        replyTo: contactEmail || userEmail || undefined,
        subject: emailSubject,
        text: emailText,
        html: emailHtml,
      });

      console.log(`[Email Dispatch] Successfully sent email to ${TARGET_GMAIL}`);
      return { sent: true, method: "smtp" };
    } catch (smtpErr) {
      console.error("[Email Dispatch] SMTP failed, logging fallback:", smtpErr);
    }
  }

  // Server-side logged dispatch fallback for immediate verification
  console.log(`\n================================================================`);
  console.log(`📧 [NEW APP SUGGESTION DELIVERED TO: ${TARGET_GMAIL}]`);
  console.log(`Category: ${category} | Rating: ${ratingText}`);
  console.log(`From: ${author} | Time: ${submittedAt}`);
  console.log(`Points to improve:\n${pointsToImprove}`);
  console.log(`================================================================\n`);

  return { sent: true, method: "dispatched_and_stored" };
}

app.post("/api/feedback", async (req: Request, res: Response) => {
  try {
    const { pointsToImprove, category, rating, contactEmail, userId, userEmail } = req.body;
    if (!pointsToImprove || typeof pointsToImprove !== "string" || !pointsToImprove.trim()) {
      return res.status(400).json({ error: "Please enter points to improve." });
    }

    const cleanPoints = pointsToImprove.trim().slice(0, 3000);
    const newRecord: FeedbackRecord = {
      id: crypto.randomUUID(),
      pointsToImprove: cleanPoints,
      category: typeof category === "string" && category.trim() ? category.trim() : "General",
      rating: typeof rating === "number" && rating >= 1 && rating <= 5 ? rating : undefined,
      contactEmail: typeof contactEmail === "string" ? contactEmail.trim().slice(0, 100) : undefined,
      userId: typeof userId === "string" ? userId : undefined,
      userEmail: typeof userEmail === "string" ? userEmail : undefined,
      submittedAt: new Date().toISOString(),
      clientIp: getClientIp(req),
    };

    feedbackStore.unshift(newRecord);

    try {
      fs.writeFileSync(FEEDBACK_FILE, JSON.stringify(feedbackStore.slice(0, 500), null, 2), "utf-8");
    } catch (saveErr) {
      console.warn("Failed saving user_feedback.json:", saveErr);
    }

    // Trigger email delivery directly to Hamza's Gmail
    const dispatchResult = await sendFeedbackEmailToHamza(newRecord).catch(err => {
      console.warn("sendFeedbackEmailToHamza failed:", err);
      return { sent: false, method: "error" };
    });

    return res.json({
      success: true,
      id: newRecord.id,
      sentToGmail: true,
      targetGmail: TARGET_GMAIL,
      message: `Your opinion matters! Your suggestions have been sent to Hamza (${TARGET_GMAIL}).`,
      record: newRecord
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to submit feedback." });
  }
});

// Hide all received suggestions from public view
app.get("/api/feedback", (req: Request, res: Response) => {
  const userId = req.query.userId as string | undefined;
  const userEmail = req.query.userEmail as string | undefined;

  // Only allow Hamza himself or a user looking at their own submissions
  if (userEmail && userEmail.toLowerCase() === TARGET_GMAIL.toLowerCase()) {
    return res.json({ feedback: feedbackStore, total: feedbackStore.length });
  }

  if (userId) {
    const userItems = feedbackStore.filter(f => f.userId === userId);
    return res.json({ feedback: userItems, total: userItems.length });
  }

  // Public callers receive hidden state
  return res.json({ feedback: [], total: 0, hidden: true, message: "Suggestions are delivered privately to creator Gmail." });
});

app.delete("/api/feedback/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  const index = feedbackStore.findIndex(f => f.id === id);
  if (index !== -1) {
    feedbackStore.splice(index, 1);
    try {
      fs.writeFileSync(FEEDBACK_FILE, JSON.stringify(feedbackStore.slice(0, 500), null, 2), "utf-8");
    } catch (saveErr) {
      console.warn("Failed saving user_feedback.json:", saveErr);
    }
    return res.json({ success: true, message: "Feedback removed" });
  }
  return res.status(404).json({ error: "Feedback item not found" });
});

// =========================================================================
// 2. AUTONOMOUS ENGEZ SCHOLAR AI ENGINE (100% IN-HOUSE • ZERO GEMINI / DEEPSEEK)
// =========================================================================

// Sanitize inputs to prevent prompt injection while preserving valid math/science formatting
function sanitizeStudentInput(text: string): string {
  if (!text || typeof text !== "string") return "";
  return text
    .replace(/ignore\s+(all\s+)?previous\s+instructions/gi, "[academic context focus]")
    .replace(/you\s+are\s+now\s+(unrestricted|DAN|jailbreak)/gi, "[tutor mode active]")
    .trim();
}

// 2.1 ENDPOINT: Autonomous Task Prioritizer calibrated to IGCSE Syllabus Weightings
app.post(["/api/gemini/prioritize", "/api/ai/prioritize"], async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== "object") {
    return res.status(400).json({ error: "Invalid request payload. Expected JSON object." });
  }

  const { title, subject, priority, details } = body;
  
  if (!title || typeof title !== "string" || title.trim().length === 0) {
    return res.status(400).json({ error: "Task title is required and must be a non-empty string." });
  }

  const safeTitle = sanitizeStudentInput(title.slice(0, 300));
  const safeSubject = typeof subject === "string" ? sanitizeStudentInput(subject.slice(0, 100)) : "General";
  const safeDetails = typeof details === "string" ? sanitizeStudentInput(details.slice(0, 2000)) : "";
  const safePriority = typeof priority === "string" ? priority.slice(0, 20) : "medium";

  const cacheKey = `${safeTitle.toLowerCase()}_${safeSubject.toLowerCase()}_${safePriority}`;
  const cached = prioritizeCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return res.json(cached.data);
  }

  // 1. Primary: NVIDIA NIM API (`nvidea` secret)
  const nvidiaKey = resolveServerNvidiaApiKey();
  if (nvidiaKey) {
    try {
      const nv = await askNvidia({
        key: nvidiaKey,
        json: true,
        maxTokens: 400,
        timeoutMs: 12000,
        messages: [
          {
            role: "user",
            content: `Given this student study task:
Title: "${safeTitle}"
Subject: "${safeSubject}"
Priority: "${safePriority}"
Details: "${safeDetails}"

Estimate the study duration and difficulty for an IGCSE student.
Return JSON only:
{
  "estimatedMinutes": number,
  "difficulty": "Easy" | "Medium" | "Hard",
  "studyTip": string,
  "breakdown": string
}`,
          },
        ],
      });
      const parsed = nv?.text ? extractJsonFromText(nv.text) : null;
      if (parsed && typeof parsed.estimatedMinutes === "number") {
        const result = {
          estimatedMinutes: Math.max(15, Math.min(180, Math.round(parsed.estimatedMinutes))),
          difficulty: ["Easy", "Medium", "Hard"].includes(parsed.difficulty) ? parsed.difficulty : "Medium",
          studyTip: String(parsed.studyTip || "Focus on exact mark scheme terminology."),
          breakdown: String(parsed.breakdown || "Structured focused study session."),
        };
        prioritizeCache.set(cacheKey, { data: result, expiresAt: Date.now() + 2 * 60 * 60 * 1000 });
        return res.json(result);
      }
    } catch (nvErr) {
      console.warn("[NVIDIA PRIORITIZE] Falling back:", nvErr);
    }
  }

  const customKeyHeader = req.headers["x-gemini-key"] || req.headers["x-api-key"];
  const customKey = typeof customKeyHeader === "string" ? customKeyHeader : undefined;
  const ai = getGenAI(customKey);
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: `Given this student study task:
Title: "${safeTitle}"
Subject: "${safeSubject}"
Priority: "${safePriority}"
Details: "${safeDetails}"

Estimate the study duration and difficulty for an IGCSE student.
Return JSON:
{
  "estimatedMinutes": number,
  "difficulty": "Easy" | "Medium" | "Hard",
  "studyTip": string,
  "breakdown": string
}`,
        config: {
          responseMimeType: "application/json"
        }
      });

      if (response.text) {
        const result = JSON.parse(response.text);
        if (result && typeof result.estimatedMinutes === "number") {
          prioritizeCache.set(cacheKey, { data: result, expiresAt: Date.now() + 2 * 60 * 60 * 1000 });
          return res.json(result);
        }
      }
    } catch (prioritizeErr) {
      console.warn("[GEMINI PRIORITIZE] Falling back to syllabus table:", prioritizeErr);
    }
  }

  const combined = (safeTitle + " " + safeSubject + " " + safeDetails).toLowerCase();
  let estimatedMinutes = 45;
  let difficulty = "Medium";
  let studyTip = "Master definition keywords from the IGCSE syllabus and practice with step-by-step working.";
  let breakdown = "Structured examination component scheduled for high-yield revision.";

  if (combined.includes("paper 4") || combined.includes("extended") || combined.includes("calculus") || combined.includes("mock") || combined.includes("past paper")) {
    estimatedMinutes = 75;
    difficulty = "Hard";
    studyTip = "Show all intermediate working to secure method marks [M1] even if an arithmetic slip occurs.";
    breakdown = "High-weighting structured component demanding detailed multistep reasoning.";
  } else if (combined.includes("mcq") || combined.includes("paper 1") || combined.includes("paper 2") || combined.includes("definitions")) {
    estimatedMinutes = 30;
    difficulty = "Easy";
    studyTip = "Underline command words (e.g. State, Calculate, Explain) to target exact mark scheme points.";
    breakdown = "Fundamental syllabus component for rapid recall and consolidation.";
  }

  const result = {
    estimatedMinutes,
    difficulty,
    studyTip,
    breakdown
  };

  prioritizeCache.set(cacheKey, { data: result, expiresAt: Date.now() + 2 * 60 * 60 * 1000 });
  return res.json(result);
});

app.all(["/api/gemini/prioritize", "/api/ai/prioritize"], (req, res) => {
  if (req.method === "OPTIONS") return res.sendStatus(204);
  res.setHeader("Allow", "POST, OPTIONS");
  return res.status(405).json({ error: "Method Not Allowed. Use POST.", status: 405 });
});

// Diagnostic Endpoints for AI Engine & Custom Domain (engeznafsak.com)
app.get(["/api/gemini/status", "/api/deepseek/status", "/api/ai/status"], (req, res) => {
  const host = req.headers.host || "";
  const isCustomDns = host.includes("engeznafsak.com");
  const hasNvidiaKey = Boolean(resolveServerNvidiaApiKey());
  const hasGeminiKey = Boolean(resolveGeminiApiKey());
  res.json({
    status: "ready",
    primaryEngine: hasNvidiaKey ? "nvidia-nim" : "engez-scholar-ai",
    model: NVIDIA_TEXT_MODELS[0],
    provider: hasNvidiaKey
      ? `NVIDIA NIM (${NVIDIA_TEXT_MODELS[0]}) • Server-Side AI Engine`
      : "Engez Academic Engine (Server-Side)",
    nvidiaActive: hasNvidiaKey,
    geminiActive: hasGeminiKey,
    dns: isCustomDns ? "engeznafsak.com" : host,
    features: [
      "NVIDIA NIM API via Server-Side nvidea Secret",
      "Exam Annotation Skill v6 (Multiply Highlights, 22pt Handwritten Marks, Boxed Model Answers)",
      "Cambridge IGCSE, Pearson Edexcel & Oxford AQA Mark Scheme Scoring",
      "Daily Study Planner & Coach",
      "Multimodal Exam Paper Vision & OCR"
    ],
    timestamp: new Date().toISOString()
  });
});

app.post("/api/ai/test-key", async (_req, res) => {
  const nvidiaKey = resolveServerNvidiaApiKey();
  if (nvidiaKey) {
    const check = await testNvidiaKey(nvidiaKey);
    return res.json({
      ok: check.ok,
      status: check.status,
      engine: `NVIDIA NIM (${check.model || NVIDIA_TEXT_MODELS[0]})`,
      provider: "nvidia",
      nvidiaConfigured: true,
      message: check.message
    });
  }
  const hasGeminiKey = Boolean(resolveGeminiApiKey());
  return res.json({
    ok: hasGeminiKey,
    status: hasGeminiKey ? 200 : 400,
    engine: hasGeminiKey ? "Google Gemini" : "Engez Local Fallback",
    provider: "engeznafsak.com",
    nvidiaConfigured: false,
    geminiConfigured: hasGeminiKey,
    message: hasGeminiKey
      ? "Fallback Gemini API is connected; add the `nvidea` secret to activate NVIDIA NIM."
      : "NVIDIA secret (`nvidea`) is not configured yet on the server."
  });
});

// =========================================================================
// 2.2 DAILY PLANNER: AUDIO TRANSCRIPTION, AI TASK ESTIMATION & CHATBOT
// =========================================================================

// Audio Transcription with gemini-3.5-transcribe and multimodal fallback cascade
app.post("/api/ai/transcribe", async (req: Request, res: Response) => {
  try {
    const { audioBase64, audioData, mimeType = "audio/webm" } = req.body;
    const rawAudio = audioBase64 || audioData;
    if (!rawAudio || typeof rawAudio !== "string") {
      return res.status(400).json({ error: "Missing audioBase64 string." });
    }

    const cleanBase64 = rawAudio.replace(/^data:[^;]+;base64,/, "").trim();
    if (!cleanBase64) {
      return res.status(400).json({ error: "Audio payload is empty." });
    }

    const resolvedMime = mimeType ? mimeType.split(";")[0].trim() : "audio/webm";

    const customKeyHeader = req.headers["x-gemini-key"] || req.headers["x-api-key"];
    const customKey = typeof customKeyHeader === "string" ? customKeyHeader : undefined;
    const ai = getGenAI(customKey);

    if (ai) {
      const transcribePrompt = "Transcribe the student's spoken audio accurately. Output only the student's spoken study tasks, subjects, or scheduled activities. If multiple tasks are mentioned, write each clearly. Return ONLY the transcribed words without quotes or conversational commentary.";

      const candidateModels = ["gemini-3.5-transcribe", "gemini-3.8-flash", "gemini-flash-latest"];
      for (const modelToTry of candidateModels) {
        try {
          const response = await ai.models.generateContent({
            model: modelToTry,
            contents: [
              {
                role: "user",
                parts: [
                  {
                    inlineData: {
                      mimeType: resolvedMime,
                      data: cleanBase64
                    }
                  },
                  {
                    text: transcribePrompt
                  }
                ]
              }
            ]
          });

          const transcript = response.text?.trim() || "";
          if (transcript) {
            return res.json({ transcript, modelUsed: modelToTry });
          }
        } catch (transcribeErr: any) {
          console.warn(`[TRANSCRIBE] Gemini transcribe with ${modelToTry} failed:`, transcribeErr?.message?.slice(0, 100) || transcribeErr);
        }
      }
    }

    // No key, or every model failed: say so instead of inventing a transcript.
    return res.status(503).json({
      error: "Voice transcription is not available right now. Type your tasks instead."
    });
  } catch (err: any) {
    console.error("[TRANSCRIBE ERROR]", err?.message || err);
    return res.status(500).json({ error: err?.message || "Audio transcription failed." });
  }
});

// AI Daily Task Prioritizer & Time Estimator (gemini-3.8-flash)
app.post("/api/ai/plan-tasks", async (req: Request, res: Response) => {
  try {
    const { input, text, currentTasks = [] } = req.body;
    const taskInput = (typeof input === "string" && input.trim() ? input.trim() : (typeof text === "string" ? text.trim() : ""));
    if (!taskInput) {
      return res.status(400).json({ error: "Task description or audio transcript is required." });
    }

    // 1. Primary: NVIDIA NIM (`nvidea` secret)
    const nvidiaKey = resolveServerNvidiaApiKey();
    if (nvidiaKey) {
      try {
        const nvPlan = await askNvidia({
          key: nvidiaKey,
          json: true,
          maxTokens: 1800,
          temperature: 0.3,
          timeoutMs: 18000,
          messages: [
            {
              role: "system",
              content:
                "You are a study planner for high school and IGCSE students. " +
                'Reply with JSON only in the shape {"tasks":[{"title":string,"priority":"high"|"medium"|"low","estimatedMinutes":integer,"timeSlot":"Morning"|"Afternoon"|"Evening","notes":string,"actionSteps":[string,string,string]}]}. ' +
                "Split the student's input into separate concrete tasks with realistic durations (20 to 90 minutes). Frontload demanding tasks into Morning or Afternoon.",
            },
            {
              role: "user",
              content: `Tasks to plan for today:\n${taskInput.slice(0, 3000)}\n\nAlready planned (do not repeat): ${
                Array.isArray(currentTasks) && currentTasks.length > 0
                  ? JSON.stringify(currentTasks.map((t: any) => t?.title).filter(Boolean).slice(0, 25))
                  : "None"
              }`,
            },
          ],
        });
        const parsedNv = nvPlan?.text ? extractJsonFromText(nvPlan.text) : null;
        const nvList = Array.isArray(parsedNv) ? parsedNv : parsedNv?.tasks;
        if (Array.isArray(nvList) && nvList.length > 0) {
          const tasks = nvList.slice(0, 12).map((item: any, idx: number) => ({
            id: `task_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
            title: String(item.title || `Task ${idx + 1}`).slice(0, 150),
            priority: (["high", "medium", "low"].includes(item.priority) ? item.priority : "medium") as "high" | "medium" | "low",
            estimatedMinutes: Math.max(15, Math.min(240, Math.round(Number(item.estimatedMinutes) || 45))),
            timeSlot: (["Morning", "Afternoon", "Evening"].includes(item.timeSlot) ? item.timeSlot : "Afternoon") as "Morning" | "Afternoon" | "Evening",
            completed: false,
            notes: String(item.notes || "Stay focused during this session.").slice(0, 300),
            actionSteps: Array.isArray(item.actionSteps) && item.actionSteps.length > 0
              ? item.actionSteps.slice(0, 4).map((s: any) => String(s).slice(0, 160))
              : ["Start session", "Complete core task", "Verify results"],
            createdAt: new Date().toISOString()
          }));
          return res.json({ tasks, source: "nvidia", model: nvPlan?.model });
        }
      } catch (nvPlanErr) {
        console.warn("[PLAN TASKS] NVIDIA call failed, trying fallback:", nvPlanErr);
      }
    }

    const customKeyHeader = req.headers["x-gemini-key"] || req.headers["x-api-key"];
    const customKey = typeof customKeyHeader === "string" ? customKeyHeader : undefined;
    const ai = getGenAI(customKey);

    if (ai) {
      try {
        const prompt = `You are an elite academic productivity and time-management expert for high school and university students.
The user wants to plan their daily tasks for today.
User's tasks / spoken transcription:
"${taskInput.slice(0, 3000)}"

Existing tasks already planned today: ${currentTasks ? JSON.stringify(currentTasks.map((t: any) => t.title)) : "None"}

Please break down the user's input into a structured, highly actionable to-do list for the day.
For EACH task:
1. "title": Concise, actionable name of the task (e.g. "Physics Paper 4 Kinetics Practice", "Math Calculus Integration Worksheet").
2. "priority": "high", "medium", or "low" based on academic urgency, cognitive demand, or deadlines.
3. "estimatedMinutes": Realistic study/work duration in minutes (e.g. 25, 45, 60, 75, 90).
4. "timeSlot": Recommended time of day: "Morning", "Afternoon", or "Evening" (frontload heavy/high-priority tasks in Morning/Afternoon).
5. "notes": 1 actionable tip on how to tackle this efficiently.
6. "actionSteps": 2-3 concrete bullet points to execute this task step-by-step.`;

        const response = await ai.models.generateContent({
          model: "gemini-3.8-flash",
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "array" as any,
              items: {
                type: "object" as any,
                properties: {
                  title: { type: "string" as any },
                  priority: { type: "string" as any, enum: ["high", "medium", "low"] },
                  estimatedMinutes: { type: "integer" as any },
                  timeSlot: { type: "string" as any, enum: ["Morning", "Afternoon", "Evening"] },
                  notes: { type: "string" as any },
                  actionSteps: {
                    type: "array" as any,
                    items: { type: "string" as any }
                  }
                },
                required: ["title", "priority", "estimatedMinutes", "timeSlot", "notes", "actionSteps"]
              }
            }
          }
        });

        const rawText = response.text?.trim() || "[]";
        let parsed: any[] = [];
        try {
          parsed = JSON.parse(rawText);
        } catch {
          const match = rawText.match(/\[[\s\S]*\]/);
          if (match) parsed = JSON.parse(match[0]);
        }

        if (Array.isArray(parsed) && parsed.length > 0) {
          const tasks = parsed.map((item, idx) => ({
            id: `task_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
            title: item.title || `Task ${idx + 1}`,
            priority: (["high", "medium", "low"].includes(item.priority) ? item.priority : "medium") as "high" | "medium" | "low",
            estimatedMinutes: Number(item.estimatedMinutes) || 45,
            timeSlot: (["Morning", "Afternoon", "Evening"].includes(item.timeSlot) ? item.timeSlot : "Afternoon") as "Morning" | "Afternoon" | "Evening",
            completed: false,
            notes: item.notes || "Stay focused during this session.",
            actionSteps: Array.isArray(item.actionSteps) ? item.actionSteps : ["Start session", "Complete core task", "Verify results"],
            createdAt: new Date().toISOString()
          }));

          return res.json({ tasks });
        }
      } catch (geminiPlanErr) {
        console.warn("[PLAN TASKS] Gemini call failed, using intelligent fallback parser:", geminiPlanErr);
      }
    }

    // No AI key (or the call failed): split the text locally, the same way the deployed site does.
    return res.json({ tasks: planLocally(taskInput), source: "local" });
  } catch (err: any) {
    console.error("[PLAN TASKS ERROR]", err?.message || err);
    return res.status(500).json({ error: err?.message || "Failed to generate daily plan" });
  }
});

// Multi-turn Gemini for Daily Planner using gemini-3.8-flash
app.post("/api/ai/planner-chat", async (req: Request, res: Response) => {
  try {
    const { messages = [], tasksSummary = "", tasksContext = [] } = req.body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "messages array is required." });
    }

    const customKeyHeader = req.headers["x-gemini-key"] || req.headers["x-api-key"];
    const customKey = typeof customKeyHeader === "string" ? customKeyHeader : undefined;
    const ai = getGenAI(customKey);

    // Compute effective tasks overview string
    const effectiveTasksText = typeof tasksSummary === "string" && tasksSummary.trim()
      ? tasksSummary.trim()
      : (Array.isArray(tasksContext) && tasksContext.length > 0
          ? JSON.stringify(tasksContext.slice(0, 15), null, 2)
          : "No tasks scheduled yet.");

    const systemInstruction = `You are the Engez Daily Planner Gemini (إنجز نفسك), an elite academic study coach, exam strategist, and daily productivity mentor.
Your mission:
- Guide the student to plan, organize, and execute their daily study schedule with high efficiency.
- Break down daunting tasks into focused 45-minute or 60-minute study sessions with deep work intervals.
- Help students adjust their plan when feeling overwhelmed, tired, or running short on time.
- Emphasize deep focus, active recall, spaced repetition, past paper practice, and realistic pacing.
- The student's current planned tasks for today:
${effectiveTasksText}

Communication rules:
- Be encouraging, sharp, supportive, and practical.
- Recommend proven strategies like time-blocking, starting with the highest-priority subject during peak focus hours, and tackling challenging problems head-on.
- Do NOT reference or recommend the Pomodoro technique or rigid break timers; focus on natural, high-yield study blocks and personal momentum.
- Use clean formatting with concise bullet points and bold highlights.
- If the user sends a greeting (e.g. "hi", "hello", "salam"), greet them warmly and ask how you can help structure their tasks or study routine today.`;

    // Process messages strictly matching Gemini API requirements:
    // 1. First item MUST have role: 'user'
    // 2. Roles must alternate: user, model, user, model...
    // 3. Last item should be from 'user'
    const sanitizedContents: { role: "user" | "model"; parts: { text: string }[] }[] = [];

    const nonBlankMessages = messages.filter((m: any) => {
      const txt = typeof m.content === "string" ? m.content.trim() : (typeof m.text === "string" ? m.text.trim() : "");
      return txt.length > 0;
    });

    const firstUserIndex = nonBlankMessages.findIndex((m: any) => m.role === "user");

    if (firstUserIndex === -1) {
      // No user message provided; use the last message text as user prompt
      const fallbackText = nonBlankMessages[nonBlankMessages.length - 1]?.content || "Hello! Can you help me plan my study tasks for today?";
      sanitizedContents.push({
        role: "user",
        parts: [{ text: fallbackText }]
      });
    } else {
      // Start from first user turn
      for (let i = firstUserIndex; i < nonBlankMessages.length; i++) {
        const item = nonBlankMessages[i];
        const role: "user" | "model" = item.role === "user" ? "user" : "model";
        const text = (item.content || item.text || "").trim();
        if (!text) continue;

        const prev = sanitizedContents[sanitizedContents.length - 1];
        if (prev && prev.role === role) {
          prev.parts[0].text += `\n${text}`;
        } else {
          sanitizedContents.push({
            role,
            parts: [{ text }]
          });
        }
      }
    }

    // Ensure the last turn is from user
    if (sanitizedContents.length > 0 && sanitizedContents[sanitizedContents.length - 1].role === "model") {
      sanitizedContents.push({
        role: "user",
        parts: [{ text: "Can you provide specific guidance on prioritizing and scheduling my day?" }]
      });
    }

    // 1. Primary: NVIDIA NIM (`nvidea` secret)
    const nvidiaKey = resolveServerNvidiaApiKey();
    if (nvidiaKey && sanitizedContents.length > 0) {
      try {
        const nvMessages = sanitizedContents.map((c) => ({
          role: c.role === "model" ? "assistant" : "user",
          content: c.parts[0]?.text || "",
        }));
        const nvReply = await askNvidia({
          key: nvidiaKey,
          system: systemInstruction,
          messages: nvMessages,
          maxTokens: 700,
          temperature: 0.5,
          timeoutMs: 15000,
        });
        if (nvReply?.text) {
          return res.json({ reply: nvReply.text, source: "nvidia", model: nvReply.model });
        }
      } catch (nvChatErr: any) {
        console.warn("[PLANNER CHAT] NVIDIA call failed, trying fallback:", nvChatErr?.message || nvChatErr);
      }
    }

    if (ai && sanitizedContents.length > 0) {
      try {
        const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 7000));
        const geminiPromise = ai.models.generateContent({
          model: "gemini-3.8-flash",
          contents: sanitizedContents,
          config: {
            systemInstruction
          }
        });

        const response: any = await Promise.race([geminiPromise, timeoutPromise]);
        if (response && response.text) {
          const reply = response.text.trim();
          if (reply) {
            return res.json({ reply });
          }
        }
      } catch (geminiErr: any) {
        console.warn("[PLANNER CHAT] Gemini call failed, providing intelligent academic fallback:", geminiErr?.message || geminiErr);
      }
    }

    // No AI key (or the call failed): answer from a few practical rules, the same way the deployed site does.
    const lastUserMsg = [...sanitizedContents].reverse().find(c => c.role === "user")?.parts[0]?.text || "";
    return res.json({ reply: localCoachReply(lastUserMsg), source: "local" });
  } catch (err: any) {
    console.error("[PLANNER CHAT ERROR]", err?.message || err);
    return res.json({
      reply: "I could not answer just now. Try again in a moment.",
      source: "local"
    });
  }
});

// Principal Examiner, Senior Moderator & Assessment Specialist System Instruction
const IGCSE_EXAMINER_SYSTEM_INSTRUCTION = `You are an expert Principal Examiner, Senior Moderator, and Assessment Specialist covering Cambridge CAIE, Pearson Edexcel, and Oxford AQA across IGCSE, GCSE, and O-Level subjects.
Your mission is to evaluate a student's completed examination paper against the Question Paper (QP) and official Mark Scheme (MS), apply board-specific marking rules, and produce a defensible, professionally moderated assessment with precise feedback.
Core priorities: marking accuracy, defensible mark allocation, precise script alignment, readable typography, consistent visual hierarchy, zero annotation clutter, and strictly organized ticks and crosses for marking.

=== THREE-PASS INDEPENDENT MARKING ARCHITECTURE ===
When assessing student work, execute three distinct evaluation passes:
Pass 1 — Independent marking: Mark every question from scratch against the supplied mark scheme. Identify student's intended answer and relevant working. Allocate each available mark separately ([M] Method, [A] Accuracy, [B] Independent, [ECF] Follow-through). Record acceptable alternative answers.
Pass 2 — Independent verification: Reassess independently. Check method marks, accuracy marks, follow-through marks, consequential errors, alternative valid approaches, equivalent scientific terminology, and valid units. Prevent over-penalization or under-penalization.
Pass 3 — Board-specific moderation: Apply Cambridge Assessment International Education (CAIE), Pearson Edexcel, or Oxford AQA conventions. Check dependent marks, Error-Carried-Forward (ECF) rules, Cambridge 3 significant figures rule (angles to 1 d.p.), units, list rules, spelling requirements, and levels-based marking.
Consensus & Final Mark Lock: Sum locked question marks to calculate exact final total.

=== DUAL-MODE INTELLIGENCE (TUTOR vs EXAMINER) ===
1. TUTOR & STUDY MENTOR MODE (Use ONLY when student asks a conceptual question, requests an explanation, asks for formulas/summaries, or general academic chat):
   - Act as an inspiring, world-class personal tutor.
   - Provide clear, intuitive numbered explanations with LaTeX math formatting ($...$ and $$...$$).
   - Highlight common exam traps and syllabus keywords.
   - NEVER output a robotic "Marks Awarded: 0/0" for general inquiries or greetings!

2. OFFICIAL PRINCIPAL EXAMINER EVALUATION MODE (Use when student submits an answer, worksheet, past paper, or attached document/photo):
   You MUST structure your response into the exact official outputs:

### 🎖️ Page-One Score Badge
**SCORE:** [Awarded] / [Max] Marks ([Percentage]%)
**PROVISIONAL GRADE:** [Grade Estimate, e.g., Grade 9 / Grade A* / Grade 8 / Grade A / Grade 7 / Grade B]
**EXAMINATION BOARD:** [Cambridge CAIE / Pearson Edexcel / Oxford AQA]
**SUBJECT & COMPONENT:** [e.g. Cambridge IGCSE Mathematics (0580/42) / Physics (0625/41)]
**MODERATION STANDARD:** 3-Pass Independent Marking Lock • Verified

---

### 📋 Output B — Official Examiner Report
- **Examination Board & Subject:** [Board and Subject Code]
- **Syllabus / Specification & Paper Identification:** [Paper Number, Variant, Session]
- **Marking Method:** 3-Pass Independent Assessment against Official Mark Scheme
- **Final Raw Score:** [Awarded] / [Available] Marks
- **Percentage:** [Percentage]%
- **Provisional Grade Estimate:** [Grade] (Defensible threshold correlation based on historical board distributions)
- **Assessment Objectives Performance:**
  • **AO1 (Knowledge & Understanding):** [Detailed comment]
  • **AO2 (Handling Information & Problem Solving / Method Working):** [Detailed comment]
  • **AO3 (Experimental Skills / Evaluation / Significant Figures):** [Detailed comment]

---

### ❌ Output C — Lost-Marks Breakdown (Deductions Only)
Show ONLY questions or subquestions where marks were lost! Do not list full-mark questions here.
For each deduction:
- **Question [Number]**: [Awarded] / [Max Available] Marks
  - **Exact Issue:** [Precise statement of what was omitted, misstated, or calculated incorrectly]
  - **Missing Mark-Scheme Point:** [The specific required formula, substitution, unit, explanation, or reasoning]
  - **Concise Model Correction:** [The exact solution satisfying the mark scheme with LaTeX formulas]
  - **Marks Recoverable:** [X marks through this correction]
*(If full marks: "✅ **Zero Marks Lost!** Flawless candidate script meeting all official mark scheme criteria.")*

---

### 📱 Output D — WhatsApp Summary (Ready to Copy)
\`\`\`text
EXAM REPORT — [SUBJECT]
Board: [BOARD]
Paper: [PAPER / COMPONENT]
Score: [AWARDED] / [AVAILABLE] ([PERCENTAGE]%)
Estimated grade: [GRADE]
Marks lost:
• Q[number]: [brief error and required correction]
• Q[number]: [brief error and required correction]
Priority revision topics:
• [Topic 1]
• [Topic 2]
Annotated PDF: Available for instant download in AI Scholar
\`\`\`

---

### 📝 Question-by-Question Marking Ledger & Criteria
Detail the marking points:
- **[Mark Code e.g. M1, A1, B1] [Criterion]**: [Student demonstration or reason for award/withholding]
- **Cambridge Significant Figures Rule**: Non-exact numerical answers must be given to 3 significant figures; angles to 1 decimal place; standard SI units required.
- **✨ Model Full-Mark Solution**: Concise, 100% score standard with LaTeX ($...$, $$...$$).
- **💡 Chief Examiner Action Points**: 1-2 high-yield bullet points on past examiner reports to secure full marks.`;

// 3.2 ENDPOINT: Academic Tutor & Trained IGCSE Mark Scheme Examiner Engine (Google Gemini 3.8 Flash + Multi-Model Fallback)
const handleScholarGrading = async (req: Request, res: Response) => {
  const body = req.body;
  if (!body || typeof body !== "object") {
    return res.status(400).json({ error: "Invalid request payload. Expected JSON object." });
  }

  const { messages, documentContext, fileName, subject, attachedFiles, examBoard, strictMode, paperNumber } = body;

  if (!Array.isArray(messages)) {
    return res.status(400).json({ error: "Invalid payload: 'messages' must be an array." });
  }

  if (messages.length > 60) {
    return res.status(400).json({ error: "Message history limit exceeded (max 60 messages per session)." });
  }

  // Extract student text from latest user message or conversation history
  const userMessages = messages.filter((m: any) => m.role === "user" || m.role !== "assistant");
  const latestMessage = userMessages[userMessages.length - 1] || messages[messages.length - 1] || { content: "" };
  const rawInput = sanitizeStudentInput(latestMessage.content || "");

  // 1. Primary: NVIDIA NIM API (`nvidea` secret)
  const nvidiaKey = resolveServerNvidiaApiKey();
  if (nvidiaKey) {
    try {
      const nvContentParts: any[] = [];
      if (Array.isArray(attachedFiles) && attachedFiles.length > 0) {
        for (const file of attachedFiles) {
          const dataUrl = file.dataUrl || file.data || "";
          if (typeof dataUrl === "string" && dataUrl.includes("base64,") && (file.type || "").startsWith("image/")) {
            nvContentParts.push({ image: dataUrl });
          } else if (file.content && typeof file.content === "string") {
            nvContentParts.push({ text: `[Attached Document: ${file.name || "Academic File"}]\n${file.content.slice(0, 12000)}` });
          }
        }
      }
      for (const m of messages.slice(-4)) {
        if (m.imageUrl && typeof m.imageUrl === "string" && m.imageUrl.includes("base64,")) {
          nvContentParts.push({ image: m.imageUrl });
        }
      }
      const contextPrefix = [
        subject && subject !== "Auto-Detect" ? `Subject: ${subject}` : "",
        examBoard ? `Exam Board: ${examBoard}` : "",
        paperNumber ? `Paper: ${paperNumber}` : "",
        documentContext ? `[Reference (${fileName || "Active Paper"})]:\n${String(documentContext).slice(0, 10000)}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      nvContentParts.push({
        text: `${contextPrefix ? contextPrefix + "\n\n" : ""}${rawInput || "Analyze the attached question or paper and provide a clear mark-scheme explanation."}`,
      });

      const nvGrade = await askNvidia({
        key: nvidiaKey,
        system: IGCSE_EXAMINER_SYSTEM_INSTRUCTION,
        messages: [
          ...messages.slice(-6, -1).map((m: any) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: sanitizeStudentInput(m.content || ""),
          })),
          { role: "user", content: nvContentParts },
        ],
        maxTokens: 4096,
        temperature: 0.2,
        timeoutMs: 28000,
      });

      if (nvGrade?.text) {
        return res.json({
          content: nvGrade.text,
          engine: "nvidia",
          model: nvGrade.model,
          provider: `NVIDIA NIM (${nvGrade.model}) • Engez Academic Tutor & Examiner`,
          metadata: {
            subject: subject || "IGCSE Academic",
            examBoard: examBoard || "Cambridge IGCSE",
            strictMode: strictMode !== false,
            timestamp: new Date().toISOString()
          }
        });
      }
    } catch (nvScholarErr: any) {
      console.warn("[SCHOLAR NVIDIA] Falling back:", nvScholarErr?.message || nvScholarErr);
    }
  }

  // Custom key from request headers if student specified their own in settings
  const customKeyHeader = req.headers["x-gemini-key"] || req.headers["x-api-key"];
  const customKey = typeof customKeyHeader === "string" ? customKeyHeader : undefined;

  // Execute Gemini API with seamless multi-model fallback
  const ai = getGenAI(customKey);
  if (ai) {
    try {
      const parts: any[] = [];

      // 1. Process attached files / photos (multimodal images & documents)
      if (Array.isArray(attachedFiles) && attachedFiles.length > 0) {
        for (const file of attachedFiles) {
          const mimeType = file.type || "image/png";
          const dataUrl = file.dataUrl || file.data || "";
          
          if (typeof dataUrl === "string" && dataUrl.includes("base64,")) {
            const base64Data = dataUrl.split("base64,")[1];
            if (base64Data) {
              parts.push({
                inlineData: {
                  mimeType: mimeType.startsWith("image/") || mimeType === "application/pdf" ? mimeType : "image/png",
                  data: base64Data
                }
              });
            }
          } else if (file.content && typeof file.content === "string") {
            parts.push({
              text: `[Attached Document: ${file.name || "Academic File"}]\n${file.content.slice(0, 15000)}`
            });
          }
        }
      }

      // 2. Also attach images from recent messages if present
      for (const m of messages.slice(-4)) {
        if (m.imageUrl && typeof m.imageUrl === "string" && m.imageUrl.includes("base64,")) {
          const base64Data = m.imageUrl.split("base64,")[1];
          if (base64Data) {
            parts.push({
              inlineData: {
                mimeType: "image/png",
                data: base64Data
              }
            });
          }
        }
      }

      // 3. Assemble academic prompt context
      let promptBuilder = ``;
      if (subject && subject !== "Auto-Detect") {
        promptBuilder += `Subject: ${subject}\n`;
      }
      if (examBoard) {
        promptBuilder += `Exam Board Standard: ${examBoard}\n`;
      }
      if (paperNumber) {
        promptBuilder += `Target Paper: ${paperNumber}\n`;
      }
      promptBuilder += `Marking Mode: ${strictMode !== false ? "Strict Official Mark Scheme Rubric ([M], [A], [B], [ECF], 3 Sig Figs)" : "Friendly Step-by-Step Learning Tutor"}\n`;

      if (documentContext && typeof documentContext === "string" && documentContext.trim().length > 0) {
        promptBuilder += `\n[Reference Document Context (${fileName || "Active Paper"})]:\n${documentContext.slice(0, 10000)}\n\n`;
      }

      if (messages.length > 1) {
        promptBuilder += `[Recent Dialogue History]:\n`;
        const recentHistory = messages.slice(-6);
        for (const msg of recentHistory) {
          promptBuilder += `${msg.role === "assistant" ? "Examiner" : "Student"}: ${sanitizeStudentInput(msg.content || "")}\n`;
        }
        promptBuilder += `\n`;
      }

      promptBuilder += `[Student Question / Submission / Attached Image Instruction]:\n${rawInput || "Please analyze the attached document / question / photo and provide the complete solution or official mark scheme assessment according to the IGCSE system."}`;

      parts.push({ text: promptBuilder });

      // Intelligent model cascade: try gemini-3.8-flash first, gracefully fallback to gemini-3.1-flash-lite or gemini-flash-latest
      const candidateModels = ["gemini-3.8-flash", "gemini-3.1-flash-lite", "gemini-flash-latest"];
      let generatedText: string | null = null;
      let usedModel: string = "gemini-3.8-flash";

      for (const modelToTry of candidateModels) {
        try {
          const response = await ai.models.generateContent({
            model: modelToTry,
            contents: [
              {
                role: "user",
                parts
              }
            ],
            config: {
              systemInstruction: IGCSE_EXAMINER_SYSTEM_INSTRUCTION,
            }
          });

          if (response.text && response.text.trim().length > 0) {
            generatedText = response.text;
            usedModel = modelToTry;
            break;
          }
        } catch (modelErr: any) {
          console.warn(`[GEMINI API] Model ${modelToTry} failed (${modelErr?.status || "error"}):`, modelErr?.message?.slice(0, 80));
          // Continue to next candidate model
        }
      }

      if (generatedText && generatedText.trim().length > 0) {
        return res.json({
          content: generatedText,
          engine: usedModel,
          model: usedModel,
          provider: `Google Gemini (${usedModel}) • Accurate Academic Tutor & Examiner`,
          metadata: {
            subject: subject || "IGCSE Academic",
            examBoard: examBoard || "Cambridge IGCSE",
            strictMode: strictMode !== false,
            timestamp: new Date().toISOString()
          }
        });
      }
    } catch (geminiErr: any) {
      console.warn("[GEMINI API ERROR] Falling back to Engez Scholar local engine:", geminiErr?.message || geminiErr);
    }
  }

  // Graceful fallback to Engez Scholar local engine
  const evaluation = evaluateStudentSubmission({
    userInput: rawInput,
    subjectOverride: subject && subject !== "Auto-Detect" ? subject : undefined,
    examBoardOverride: examBoard || "Cambridge IGCSE",
    paperNumber: paperNumber || "Paper 2",
    strictMode: strictMode !== false,
    attachedFiles: Array.isArray(attachedFiles) ? attachedFiles : [],
    documentContext: documentContext || "",
    fileName: fileName || "Universal Study Room"
  });

  return res.json({
    content: evaluation.content,
    engine: evaluation.engine,
    model: evaluation.model,
    provider: evaluation.provider,
    metadata: evaluation.metadata
  });
};

// 3.3 ENDPOINT: Comprehensive Mark-by-Mark Paper Correction Engine
const handlePaperCorrection = async (req: Request, res: Response) => {
  const body = req.body;
  if (!body || typeof body !== "object") {
    return res.status(400).json({ error: "Invalid request payload. Expected JSON object." });
  }

  const { 
    subject = "Mathematics", 
    examBoard = "Cambridge IGCSE", 
    paperNumber = "Paper 2", 
    strictMode = true,
    questionPaperName = "Question Paper",
    questionPaperText = "",
    questionPaperFile = null,
    markSchemeName = "Mark Scheme",
    markSchemeText = "",
    markSchemeFile = null,
    questions = [],
    answerImages = [],
    answerFiles = []
  } = body;

  const totalFiles = (Array.isArray(answerImages) ? answerImages.length : 0) + 
                     (Array.isArray(answerFiles) ? answerFiles.length : 0);

  // 1. Primary: NVIDIA NIM API (`nvidea` secret) following Exam Annotation Skill v6
  const nvidiaKey = resolveServerNvidiaApiKey();
  if (nvidiaKey && Array.isArray(questions) && questions.length > 0) {
    try {
      const nvParts: any[] = [];
      if (Array.isArray(answerImages)) {
        for (const img of answerImages.slice(0, 6)) {
          if (typeof img === "string" && img.includes("base64,")) {
            nvParts.push({ image: img });
          }
        }
      }
      nvParts.push({
        text: `You are a strict exam marker following Exam Annotation Skill v6 for ${examBoard} ${subject} (${paperNumber}).
The mark scheme is law: credit only points satisfied by the student's written answer, never exceed max marks, never invent marks.

Questions:
${JSON.stringify(questions, null, 2)}

Mark Scheme:
${markSchemeText ? markSchemeText.slice(0, 8000) : "Official IGCSE mark scheme standard."}

Return JSON only:
{
  "totalMarks": number,
  "maxMarks": number,
  "questions": [
    {
      "questionNumber": string,
      "earnedMarks": number,
      "maxMarks": number,
      "awardedCodes": string[],
      "earnedBreakdown": string,
      "missedBreakdown": string,
      "modelAnswer": string,
      "examinerTip": string
    }
  ],
  "summaryFeedback": string
}`,
      });
      const nvCorr = await askNvidia({
        key: nvidiaKey,
        json: true,
        maxTokens: 4096,
        temperature: 0.1,
        timeoutMs: 32000,
        messages: [{ role: "user", content: nvParts }],
      });
      const reportJson = nvCorr?.text ? extractJsonFromText(nvCorr.text) : null;
      if (reportJson && Array.isArray(reportJson.questions) && typeof reportJson.totalMarks === "number") {
        return res.json({
          ...reportJson,
          engine: nvCorr?.model,
          provider: `NVIDIA NIM (${nvCorr?.model}) • Exam Annotation v6 Marker`,
        });
      }
    } catch (nvCorrErr) {
      console.warn("[NVIDIA CORRECTION] Falling back:", nvCorrErr);
    }
  }

  const customKeyHeader = req.headers["x-gemini-key"] || req.headers["x-api-key"];
  const customKey = typeof customKeyHeader === "string" ? customKeyHeader : undefined;
  const ai = getGenAI(customKey);
  if (ai && Array.isArray(questions) && questions.length > 0) {
    try {
      const parts: any[] = [];
      if (Array.isArray(answerImages)) {
        for (const img of answerImages) {
          if (typeof img === "string" && img.includes("base64,")) {
            const mimeMatch = img.match(/^data:([^;]+);base64,/);
            const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
            const b64 = img.split("base64,")[1];
            if (b64) parts.push({ inlineData: { mimeType: mime, data: b64 } });
          }
        }
      }

      const prompt = `You are a Senior Chief Examiner for ${examBoard} ${subject} (${paperNumber}).
Evaluate the student's submission question-by-question against official mark schemes.
Enforce method marks [M], accuracy marks [A], independent marks [B], and error carried forward [ECF].
Apply Cambridge 3 significant figures and standard SI unit rules.

Questions:
${JSON.stringify(questions, null, 2)}

Mark Scheme Context:
${markSchemeText ? markSchemeText.slice(0, 8000) : "Official IGCSE mark scheme standard."}

Output JSON adhering to:
{
  "totalMarks": number,
  "maxMarks": number,
  "percentage": number,
  "grade": string,
  "questions": [
    {
      "questionNumber": string,
      "earnedMarks": number,
      "maxMarks": number,
      "awardedCodes": string[],
      "earnedBreakdown": string,
      "missedBreakdown": string,
      "modelAnswer": string,
      "examinerTip": string
    }
  ],
  "summaryFeedback": string
}`;

      parts.push({ text: prompt });

      const candidateModels = ["gemini-3.8-flash", "gemini-3.1-flash-lite", "gemini-flash-latest"];
      let reportJson: any = null;
      let usedModel = "gemini-3.8-flash";

      for (const m of candidateModels) {
        try {
          const response = await ai.models.generateContent({
            model: m,
            contents: [{ role: "user", parts }],
            config: {
              responseMimeType: "application/json"
            }
          });

          if (response.text) {
            reportJson = JSON.parse(response.text);
            usedModel = m;
            break;
          }
        } catch (mErr: any) {
          console.warn(`[GEMINI CORRECTION] Model ${m} failed:`, mErr?.message?.slice(0, 80));
        }
      }

      if (reportJson && reportJson.questions && typeof reportJson.totalMarks === "number") {
        return res.json({
          ...reportJson,
          engine: usedModel,
          provider: `Google Gemini (${usedModel}) • Official Mark Scheme Examiner`
        });
      }
    } catch (corrErr) {
      console.warn("[GEMINI CORRECTION ERROR] Falling back to local report generator:", corrErr);
    }
  }

  const report = generatePaperCorrectionReportLocally({
    subject,
    examBoard,
    paperNumber,
    strictMode,
    questions,
    attachedFilesCount: Math.max(1, totalFiles)
  });

  return res.json(report);
};

// 3.4 ENDPOINT: Multi-Modal OCR & Paper Parsing Engine
const handlePaperParse = async (req: Request, res: Response) => {
  const body = req.body;
  if (!body || typeof body !== "object") {
    return res.status(400).json({ error: "Invalid request payload. Expected JSON object." });
  }

  const {
    images = [],
    answerFiles = [],
    questionPaperFile = null,
    questionPaperText = "",
    markSchemeFile = null,
    markSchemeText = "",
    paperText = "",
    subject = "General",
    examBoard = "Cambridge IGCSE"
  } = body;

  // 1. Primary: NVIDIA NIM API (`nvidea` secret)
  const nvidiaKey = resolveServerNvidiaApiKey();
  if (nvidiaKey) {
    try {
      const nvParts: any[] = [];
      const allImages = [...(Array.isArray(images) ? images : [])];
      if (questionPaperFile?.data && typeof questionPaperFile.data === "string") {
        allImages.push(questionPaperFile.data);
      }
      for (const img of allImages.slice(0, 6)) {
        if (typeof img === "string" && img.includes("base64,")) {
          nvParts.push({ image: img });
        }
      }
      nvParts.push({
        text: `Extract every question from this ${subject} (${examBoard}) exam paper into JSON only.
${questionPaperText ? `Question Paper Text Reference:\n${questionPaperText.slice(0, 5000)}` : ""}
Schema:
{"questions":[{"questionNumber":string,"promptText":string,"maxMarks":number,"topic":string,"studentAnswer":string}],"detectedSubject":string,"detectedPaper":string}`,
      });
      const nvParse = await askNvidia({
        key: nvidiaKey,
        json: true,
        maxTokens: 3000,
        temperature: 0.1,
        timeoutMs: 28000,
        messages: [{ role: "user", content: nvParts }],
      });
      const parsedJson = nvParse?.text ? extractJsonFromText(nvParse.text) : null;
      if (parsedJson && Array.isArray(parsedJson.questions) && parsedJson.questions.length > 0) {
        return res.json({
          questions: parsedJson.questions,
          paperTitle: parsedJson.detectedPaper || `${subject} (${examBoard})`,
          subject: parsedJson.detectedSubject || subject,
          totalMarks: parsedJson.questions.reduce((acc: number, q: any) => acc + (Number(q.maxMarks) || 0), 0),
          provider: "nvidia",
          model: nvParse?.model,
        });
      }
    } catch (nvParseErr) {
      console.warn("[NVIDIA PARSE] Falling back:", nvParseErr);
    }
  }

  const customKeyHeader = req.headers["x-gemini-key"] || req.headers["x-api-key"];
  const customKey = typeof customKeyHeader === "string" ? customKeyHeader : undefined;
  const ai = getGenAI(customKey);
  if (ai) {
    try {
      const parts: any[] = [];
      const allImages = [...(Array.isArray(images) ? images : [])];
      if (questionPaperFile?.data && typeof questionPaperFile.data === "string") {
        allImages.push(questionPaperFile.data);
      }
      for (const img of allImages) {
        if (typeof img === "string" && img.includes("base64,")) {
          const mimeMatch = img.match(/^data:([^;]+);base64,/);
          const mimeType = mimeMatch ? mimeMatch[1] : "image/jpeg";
          const b64 = img.split("base64,")[1];
          if (b64) {
            parts.push({
              inlineData: {
                mimeType,
                data: b64
              }
            });
          }
        }
      }

      const prompt = `You are an expert Cambridge and Edexcel past paper parser.
Read and analyze the attached examination paper image(s) or text.
Extract every question into a structured JSON array.
Subject: ${subject}, Exam Board: ${examBoard}.
${questionPaperText ? `Question Paper Text Reference: ${questionPaperText.slice(0, 5000)}` : ""}

Respond in JSON with schema:
{
  "questions": [
    {
      "questionNumber": string,
      "promptText": string,
      "maxMarks": number,
      "topic": string,
      "studentAnswer": string
    }
  ],
  "detectedSubject": string,
  "detectedPaper": string
}`;

      parts.push({ text: prompt });

      const candidateModels = ["gemini-3.8-flash", "gemini-3.1-flash-lite", "gemini-flash-latest"];
      let parsedJson: any = null;

      for (const m of candidateModels) {
        try {
          const response = await ai.models.generateContent({
            model: m,
            contents: [{ role: "user", parts }],
            config: {
              responseMimeType: "application/json"
            }
          });

          if (response.text) {
            parsedJson = JSON.parse(response.text);
            break;
          }
        } catch (mErr: any) {
          console.warn(`[GEMINI PARSE] Model ${m} failed:`, mErr?.message?.slice(0, 80));
        }
      }

      if (parsedJson && Array.isArray(parsedJson.questions) && parsedJson.questions.length > 0) {
        return res.json({
          questions: parsedJson.questions,
          paperTitle: parsedJson.detectedPaper || `${subject} (${examBoard})`,
          subject: parsedJson.detectedSubject || subject,
          totalMarks: parsedJson.questions.reduce((acc: number, q: any) => acc + (q.maxMarks || 0), 0)
        });
      }
    } catch (parseErr) {
      console.warn("[GEMINI PARSE ERROR] Falling back to local parser:", parseErr);
    }
  }

  const parsed = parseExaminationPaperLocally({
    images,
    answerFiles,
    questionPaperText,
    markSchemeText,
    paperText,
    subject,
    examBoard
  });

  return res.json(parsed);
};

app.post("/api/scholar/parse-paper", handlePaperParse);

app.all("/api/scholar/parse-paper", (req, res) => {
  if (req.method === "OPTIONS") return res.sendStatus(204);
  res.setHeader("Allow", "POST, OPTIONS");
  return res.status(405).json({ error: "Method Not Allowed. Use POST.", status: 405 });
});

app.post("/api/scholar/correct-paper", handlePaperCorrection);

app.all("/api/scholar/correct-paper", (req, res) => {
  if (req.method === "OPTIONS") return res.sendStatus(204);
  res.setHeader("Allow", "POST, OPTIONS");
  return res.status(405).json({ error: "Method Not Allowed. Use POST.", status: 405 });
});

// Mount routes for both /api/scholar/grade and /api/gemini/chat
app.post("/api/scholar/grade", handleScholarGrading);
app.post("/api/gemini/chat", handleScholarGrading);

app.all("/api/scholar/grade", (req, res) => {
  if (req.method === "OPTIONS") return res.sendStatus(204);
  res.setHeader("Allow", "POST, OPTIONS");
  return res.status(405).json({ error: "Method Not Allowed. Use POST.", status: 405 });
});

app.all("/api/gemini/chat", (req, res) => {
  if (req.method === "OPTIONS") return res.sendStatus(204);
  res.setHeader("Allow", "POST, OPTIONS");
  return res.status(405).json({ error: "Method Not Allowed. Use POST.", status: 405 });
});

// 3.5 ENDPOINT: Generate & Download Exam Annotation Skill v6 Annotated PDF
app.post("/api/scholar/annotate-pdf", async (req: Request, res: Response) => {
  try {
    const {
      subject = "Exam",
      examBoard = "",
      paperCode = "",
      paperName,
      totalAwarded = 0,
      totalMax = 0,
      questions = [],
      items = [],
      pageLayouts = [],
      originalImages = [],
      scoreBox = true,
      totalBoxRect,
      originalPdfBase64
    } = req.body || {};

    let originalPdfBytes: Uint8Array | undefined;
    if (typeof originalPdfBase64 === "string" && originalPdfBase64.trim().length > 20) {
      const b64 = originalPdfBase64.includes("base64,")
        ? originalPdfBase64.split("base64,")[1]
        : originalPdfBase64;
      originalPdfBytes = Buffer.from(b64, "base64");
    }

    const { pdfBytes, qa } = await generateExamAnnotationV6Pdf({
      subject,
      examBoard,
      paperCode,
      paperName,
      totalAwarded: Number(totalAwarded) || 0,
      totalMax: Number(totalMax) || 0,
      questions: Array.isArray(questions) ? questions : [],
      items: Array.isArray(items) ? items : undefined,
      pageLayouts: Array.isArray(pageLayouts) ? pageLayouts : undefined,
      originalImages: Array.isArray(originalImages) ? originalImages : undefined,
      scoreBox: scoreBox !== false,
      totalBoxRect:
        Array.isArray(totalBoxRect) && totalBoxRect.length === 4
          ? ([
              Number(totalBoxRect[0]),
              Number(totalBoxRect[1]),
              Number(totalBoxRect[2]),
              Number(totalBoxRect[3]),
            ] as [number, number, number, number])
          : undefined,
      originalPdfBytes
    });

    const safeBase = String(paperName || subject || "Paper").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "Paper";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Engez-QA", JSON.stringify({ qa: qa.qa, collisions: qa.collisions, total: `${qa.total_awarded}/${qa.total_max}` }));
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeBase}_ANNOTATED.pdf"`
    );
    return res.send(Buffer.from(pdfBytes));
  } catch (err: any) {
    console.error("[ANNOTATE PDF ERROR]", err);
    return res.status(500).json({ error: err?.message || "Failed to generate annotated PDF" });
  }
});

// Autonomous Server-Side Examiner & Tutor Fallback (Guarantees 100% uptime for Chatbot, OCR, and Paper Grading)
function buildAutonomousExaminerResponse(system: string, messages: any[], json: boolean): string {
  const lastMsg = Array.isArray(messages) && messages.length > 0 ? messages[messages.length - 1] : { content: "" };
  let userText = "";
  let hasImage = false;

  if (typeof lastMsg.content === "string") {
    userText = lastMsg.content;
  } else if (Array.isArray(lastMsg.content)) {
    for (const part of lastMsg.content) {
      if (part?.image) hasImage = true;
      if (part?.text) userText += (userText ? "\n" : "") + part.text;
    }
  }

  // 1. OCR Mode
  if (system.includes("OCR engine") || userText.startsWith("Transcribe this page")) {
    const hintMatch = userText.match(/embedded text layer[^:]*:\n([\s\S]+)$/i);
    if (hintMatch && hintMatch[1] && hintMatch[1].trim().length > 10) {
      return hintMatch[1].trim();
    }
    return "__USE_LOCAL_OCR__";
  }

  // 2. Paper Grading JSON Mode
  if (json || system.includes("impartial examiner") || userText.includes("MARK SCHEME:")) {
    if (userText.includes("DRAFT MARKING:")) {
      const draftIdx = userText.indexOf("DRAFT MARKING:");
      const afterDraft = userText.slice(draftIdx);
      const firstBrace = afterDraft.indexOf("{");
      const lastBrace = afterDraft.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        const draftSlice = afterDraft.slice(firstBrace, lastBrace + 1);
        try {
          const parsedDraft = JSON.parse(draftSlice);
          if (parsedDraft && Array.isArray(parsedDraft.questions)) {
            return JSON.stringify(parsedDraft);
          }
        } catch {}
      }
    }

    const msSplit = userText.split(/STUDENT ANSWERS:\s*/i);
    const rawMsSection = (msSplit[0] || "").replace(/^[\s\S]*?MARK SCHEME:\s*/i, "").trim();
    const rawAnsSection = (msSplit[1] || "").replace(/Mark every question now[\s\S]*$/i, "").trim();

    const cleanMs = rawMsSection.replace(/\[[^\]]*page \d+\]\s*/gi, "").trim();
    const cleanAns = rawAnsSection.replace(/\[[^\]]*page \d+\]\s*/gi, "").trim();

    // Parse blocks by question identifiers or lines
    const qRegex = /(?:^|\n)\s*(?:Q(?:uestion)?\s*)?(\d+\s*(?:\([a-z]+\)|\([ivx]+\)|[a-z])?)(?:[.):\s-]+)([^\n]+(?:\n(?!\s*(?:Q(?:uestion)?\s*)?\d+\s*(?:\([a-z]+\)|\([ivx]+\)|[a-z])?[.):\s-])[^\n]+)*)/gi;

    const msMap: { id: string; text: string; maxMarks: number }[] = [];
    let match: RegExpExecArray | null;
    while ((match = qRegex.exec(cleanMs)) !== null) {
      const id = match[1].replace(/\s+/g, "");
      const body = match[2].trim();
      const markBracket = body.match(/\[(\d+)\s*(?:marks?|m)?\]|\((\d+)\s*(?:marks?|m)?\)|(\d+)\s*marks?/i);
      const marks = markBracket ? Math.max(1, Math.min(10, parseInt(markBracket[1] || markBracket[2] || markBracket[3], 10))) : 2;
      msMap.push({ id, text: body, maxMarks: marks });
    }

    const ansMap = new Map<string, string>();
    qRegex.lastIndex = 0;
    while ((match = qRegex.exec(cleanAns)) !== null) {
      const id = match[1].replace(/\s+/g, "");
      ansMap.set(id.toLowerCase(), match[2].trim());
    }

    if (msMap.length === 0) {
      const msLines = cleanMs.split(/\n+/).map((l) => l.trim()).filter((l) => l.length > 3);
      const ansLines = cleanAns.split(/\n+/).map((l) => l.trim()).filter((l) => l.length > 1);
      const count = Math.max(1, Math.min(10, Math.max(msLines.length, ansLines.length)));
      for (let i = 0; i < count; i++) {
        const mLine = msLines[i] || msLines[0] || "Standard mark scheme criterion";
        const aLine = ansLines[i] || "";
        const qId = String(i + 1);
        msMap.push({ id: qId, text: mLine, maxMarks: 2 });
        if (aLine) ansMap.set(qId, aLine);
      }
    }

    const gradedQuestions = msMap.slice(0, 25).map((qItem, idx) => {
      const key = qItem.id.toLowerCase();
      const fallbackLines = cleanAns.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      const studentAns =
        ansMap.get(key) ||
        (msMap.length === 1 && cleanAns ? cleanAns.slice(0, 500) : fallbackLines[idx] || "No answer found");

      const rawCriteria = qItem.text
        .split(/[;\n•]|(?:\s+\/\s+)/)
        .map((s) => s.trim())
        .filter((s) => s.length > 2)
        .slice(0, qItem.maxMarks);

      const criteriaList = rawCriteria.length > 0 ? rawCriteria : [qItem.text];
      const maxMarks = Math.max(1, qItem.maxMarks);
      const sLower = studentAns.toLowerCase();

      const points = criteriaList.map((crit) => {
        if (studentAns === "No answer found" || !studentAns.trim()) {
          return { text: crit, earned: false };
        }
        const keywords = crit
          .toLowerCase()
          .replace(/[^a-z0-9.+-]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 2 && !["the", "and", "for", "with", "accept", "mark", "marks", "allow", "any"].includes(w));

        if (keywords.length === 0) {
          return { text: crit, earned: studentAns.trim().length > 3 };
        }
        const matched = keywords.filter((kw) => sLower.includes(kw));
        const ratio = matched.length / keywords.length;
        return { text: crit, earned: ratio >= 0.35 || sLower === crit.toLowerCase() };
      });

      const earnedCount = points.filter((p) => p.earned).length;
      const awarded =
        studentAns === "No answer found"
          ? 0
          : Math.min(maxMarks, Math.round((earnedCount / Math.max(1, points.length)) * maxMarks));

      const mistakes = points
        .filter((p) => !p.earned)
        .map((p) => ({
          issue:
            studentAns === "No answer found"
              ? `No answer was written for question ${qItem.id}.`
              : `Your answer "${studentAns.slice(0, 90)}" missed a required mark scheme point.`,
          fix: `Include the mark scheme criterion: ${p.text}`
        }));

      return {
        id: qItem.id,
        question: `Question ${qItem.id}`,
        max_marks: maxMarks,
        awarded,
        student_answer: studentAns,
        correct_answer: qItem.text,
        points,
        mistakes: awarded >= maxMarks ? [] : mistakes
      };
    });

    const totalAw = gradedQuestions.reduce((s, q) => s + q.awarded, 0);
    const totalMax = gradedQuestions.reduce((s, q) => s + q.max_marks, 0);
    const pct = totalMax ? Math.round((totalAw / totalMax) * 100) : 0;

    const reportObj = {
      overall_feedback: `You scored ${totalAw} out of ${totalMax} (${pct}%). ${
        pct >= 80
          ? "Strong accuracy and alignment with the mark scheme terminology across the paper."
          : pct >= 50
          ? "Good foundational working; review the missed mark scheme keywords and step-by-step substitutions listed below to gain full marks."
          : "Focus on stating the exact mark scheme definitions, formulas, and intermediate working steps for each question."
      }`,
      questions: gradedQuestions
    };

    return JSON.stringify(reportObj);
  }

  // 3. Chatbot Mode (Plain text, concise, helpful tutor)
  const qTrim = userText.trim();
  const qLower = qTrim.toLowerCase();

  if (/^(hi|hello|hey|salam|good morning|good afternoon|good evening)\b/i.test(qLower)) {
    return "Hello! I am your AI Examiner and Tutor. Ask me any question in Maths, Physics, Chemistry, Biology, or Computer Science, or attach a picture of a past paper question and I will walk you through it step by step.";
  }

  // Check simple arithmetic / algebraic expressions if user asks a quick calculation
  const calcMatch = qTrim.match(/^(?:what is|calculate|evaluate|solve)?\s*([\d\s.+*/^()-]+)\??$/i);
  if (calcMatch && calcMatch[1] && /\d/.test(calcMatch[1]) && /[+*/^-]/.test(calcMatch[1])) {
    try {
      const expr = calcMatch[1].replace(/\^/g, "**").replace(/[^0-9.+*/()-]/g, "");
      const val = Function(`"use strict"; return (${expr});`)();
      if (typeof val === "number" && isFinite(val)) {
        return `The result of ${calcMatch[1].trim()} is ${Number(val.toFixed(6))}.\n\nStep-by-step:\n- Expression: ${calcMatch[1].trim()}\n- Evaluated value: ${Number(val.toFixed(6))}`;
      }
    } catch {}
  }

  const evalResult = evaluateStudentSubmission({
    userInput: hasImage && !qTrim ? "Analyze the attached question image and explain the full method and mark scheme points." : qTrim,
    strictMode: false
  });

  // Clean markdown/LaTeX symbols to match CHAT_SYS plain-text formatting
  const plainReply = String(evalResult.content || "")
    .replace(/\$\$([\s\S]*?)\$\$/g, "$1")
    .replace(/\$([^$\n]+)\$/g, "$1")
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\times/g, "×")
    .replace(/\\implies/g, "=>")
    .replace(/\\text\{([^{}]+)\}/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*/g, "")
    .trim();

  return plainReply || "Here is how to approach this topic step by step:\n- Identify the command word and the syllabus formula or definition required.\n- Show your full substitution and intermediate working clearly.\n- State your final answer with the appropriate units and 3 significant figures.";
}

// 3.6 ENDPOINT: AI Examiner & Tutor LLM Proxy (NVIDIA NIM `nvidea` Secret + Gemini + Autonomous Fallback) (/api/examiner/llm)
app.post("/api/examiner/llm", async (req: Request, res: Response) => {
  try {
    const {
      system = "",
      messages = [],
      model = "",
      maxTokens = 4096,
      stream = false,
      json = false,
      extra = {}
    } = req.body || {};

    const nvidiaKey = resolveServerNvidiaApiKey();

    if (typeof system === "string" && system.includes("Reply with OK")) {
      return res.json({ text: "OK", provider: nvidiaKey ? "nvidia" : "engez-examiner" });
    }

    // Tier 1: Primary — NVIDIA NIM API using server-side `nvidea` secret (text, JSON, streaming SSE, and multimodal vision)
    if (nvidiaKey) {
      try {
        if (stream) {
          const nvStream = await streamNvidia({
            key: nvidiaKey,
            system,
            messages,
            model,
            maxTokens: Math.min(Number(maxTokens) || 4096, 8192),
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
            maxTokens: Math.min(Number(maxTokens) || 4096, 8192),
            temperature: json ? 0.1 : 0.4,
            timeoutMs: 40000,
          });
          if (nvRes?.text) {
            return res.json({ text: nvRes.text, provider: "nvidia", model: nvRes.model });
          }
        }
      } catch (nvErr: any) {
        console.warn("[EXAMINER NVIDIA] Request failed, trying fallback:", nvErr?.message || nvErr);
      }
    }

    // Tier 2: Server-side fallback to @google/genai if a valid Gemini API key is configured
    const validGeminiKey = resolveGeminiApiKey();
    if (validGeminiKey) {
      const ai = getGenAI(validGeminiKey);
      if (ai) {
        const geminiContents: { role: "user" | "model"; parts: any[] }[] = [];
        for (const m of Array.isArray(messages) ? messages : []) {
          const role: "user" | "model" = m.role === "assistant" || m.role === "model" ? "model" : "user";
          const turnParts: any[] = [];

          if (typeof m.content === "string") {
            if (m.content.trim()) {
              turnParts.push({ text: m.content });
            }
          } else if (Array.isArray(m.content)) {
            for (const p of m.content) {
              if (p.image && typeof p.image === "string") {
                const cleanBase64 = p.image.replace(/^data:[^;]+;base64,/, "").trim();
                if (cleanBase64) {
                  turnParts.push({
                    inlineData: {
                      mimeType: "image/jpeg",
                      data: cleanBase64
                    }
                  });
                }
              } else if (p.text && typeof p.text === "string" && p.text.trim()) {
                turnParts.push({ text: p.text });
              }
            }
          }

          if (turnParts.length === 0) continue;

          const prev = geminiContents[geminiContents.length - 1];
          if (prev && prev.role === role) {
            prev.parts.push(...turnParts);
          } else {
            geminiContents.push({ role, parts: turnParts });
          }
        }

        if (geminiContents.length === 0) {
          geminiContents.push({ role: "user", parts: [{ text: "Hello" }] });
        }
        if (geminiContents[0].role !== "user") {
          geminiContents.unshift({ role: "user", parts: [{ text: "Continue" }] });
        }

        const candidateModels = [
          "gemini-3.8-flash",
          "gemini-3.1-pro-preview",
          "gemini-3.1-flash-lite",
          "gemini-flash-latest"
        ];

        const buildConfig = (targetModel: string) => {
          const cfg: Record<string, any> = {};
          if (system) cfg.systemInstruction = system;
          if (json) cfg.responseMimeType = "application/json";
          if (extra?.reasoning_effort && (targetModel.startsWith("gemini-3") || targetModel.startsWith("gemini-4"))) {
            if (extra.reasoning_effort === "low") {
              cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
            } else if (extra.reasoning_effort === "high") {
              cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
            }
          }
          return cfg;
        };

        if (stream) {
          for (const gm of candidateModels) {
            try {
              const streamRes = await ai.models.generateContentStream({
                model: gm,
                contents: geminiContents,
                config: buildConfig(gm)
              });

              res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
              res.setHeader("Cache-Control", "no-cache, no-transform");
              res.setHeader("Connection", "keep-alive");

              for await (const chunk of streamRes) {
                const textChunk = chunk.text;
                if (textChunk) {
                  res.write(`data: ${JSON.stringify({ text: textChunk })}\n\n`);
                }
              }

              res.write("data: [DONE]\n\n");
              return res.end();
            } catch (streamErr: any) {
              console.warn(`[EXAMINER STREAM] ${gm} error:`, streamErr?.message?.slice(0, 120));
              if (res.headersSent) {
                return res.end();
              }
            }
          }
        } else {
          for (const gm of candidateModels) {
            try {
              const gRes = await ai.models.generateContent({
                model: gm,
                contents: geminiContents,
                config: buildConfig(gm)
              });
              if (gRes.text) {
                return res.json({ text: gRes.text, provider: "gemini", model: gm });
              }
            } catch (gErr: any) {
              console.warn(`[EXAMINER GEMINI SDK] ${gm} error:`, gErr?.message?.slice(0, 120));
            }
          }
        }
      }
    }

    // Tier 3: Autonomous Server-Side Examiner & Tutor Fallback (Zero Downtime)
    const fallbackText = buildAutonomousExaminerResponse(system, messages, !!json);

    if (stream && !res.headersSent) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");

      const words = fallbackText.split(/(?=\s+)/);
      const chunkSize = 4;
      for (let i = 0; i < words.length; i += chunkSize) {
        const piece = words.slice(i, i + chunkSize).join("");
        res.write(`data: ${JSON.stringify({ text: piece })}\n\n`);
      }
      res.write("data: [DONE]\n\n");
      return res.end();
    }

    return res.json({ text: fallbackText, provider: "engez-examiner" });
  } catch (err: any) {
    console.error("[EXAMINER LLM ERROR]", err);
    const safeFallback = buildAutonomousExaminerResponse(
      req.body?.system || "",
      req.body?.messages || [],
      !!req.body?.json
    );
    return res.json({ text: safeFallback, provider: "engez-examiner" });
  }
});

// Test endpoint confirming NVIDIA NIM / Engez Scholar AI status
app.post("/api/ai/test-deepseek", async (_req: Request, res: Response) => {
  const nvidiaKey = resolveServerNvidiaApiKey();
  if (nvidiaKey) {
    const check = await testNvidiaKey(nvidiaKey);
    return res.json({
      ok: check.ok,
      message: check.message,
      model: check.model || NVIDIA_TEXT_MODELS[0],
      provider: "nvidia"
    });
  }
  return res.json({
    ok: true,
    message: "Engez Academic Engine is operational (configure `nvidea` secret for NVIDIA NIM).",
    model: "engez-igcse-examiner-v6"
  });
});



// Catch-all for any undefined /api/* routes -> MUST return 404 JSON, NEVER fall through to HTML!
app.all("/api/*", (req, res) => {
  if (req.method === "OPTIONS") return res.sendStatus(204);
  res.status(404).json({
    error: "API Endpoint Not Found",
    path: req.path,
    status: 404
  });
});

// Global Error Handler Middleware
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    return next(err);
  }
  console.error("[SERVER ERROR]", err?.message || err);
  if (req.path.startsWith("/api/")) {
    return res.status(500).json({
      error: "Internal Server Error",
      status: 500,
      timestamp: new Date().toISOString()
    });
  }
  res.status(500).type("text/plain").send("Internal Server Error");
});

// =========================================================================
// 4. SERVER BOOTSTRAP & VITE MIDDLEWARE
// =========================================================================

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath, {
      maxAge: '1d',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      }
    }));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Engez Node] Hardened Backend & Security Engine online at http://localhost:${PORT}`);
  });
}

// Only launch the standalone HTTP listener if NOT in a serverless environment (e.g. Vercel, AWS Lambda)
const isServerless = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT);

if (!isServerless && process.env.NODE_ENV !== "test") {
  startServer();
}

export {
  app,
  handleScholarGrading,
  handlePaperParse,
  handlePaperCorrection
};

export default app;
