// Who may use the AI routes, and how many papers a day.
//
// Every AI request must carry the signed-in person's own token (Firebase, or Supabase). The token
// is checked with the service that issued it, so a name typed into the browser proves nothing.
// Paper marking is counted per person per day in the USAGE store; the admin account is not counted.
import firebaseConfig from "../firebase-applet-config.json";

export const ADMIN_EMAIL = "hamzamousa26072011@gmail.com";
export const PAPERS_PER_DAY = 5;
const SUPABASE_URL = "https://qyzhbxlykgnnnwkawuhz.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_oRY3fIRvW0D2Q3rA42-gwA_xEe0x-y9";
const AI_ROUTE = /^\/api\/(examiner|scholar|gemini|ai)(\/|$)/;
const TICKET_MS = 45 * 60 * 1000;

export interface AiUser {
  uid: string;
  email: string;
  admin: boolean;
}
export interface Store {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}
export type Verify = (token: string) => Promise<AiUser | null>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });

/* ------------------------------------------------------------------ who is asking */

const seen = new Map<string, { user: AiUser; until: number }>();

function payloadOf(token: string): any {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p + "=".repeat((4 - (p.length % 4)) % 4)));
  } catch {
    return null;
  }
}

const asUser = (uid: unknown, email: unknown): AiUser | null => {
  const e = String(email || "").trim().toLowerCase();
  const u = String(uid || "");
  return u && e ? { uid: u, email: e, admin: e === ADMIN_EMAIL } : null;
};

async function askFirebase(token: string): Promise<AiUser | null> {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${(firebaseConfig as any).apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Referer: "https://engeznafsak.com/" },
    body: JSON.stringify({ idToken: token })
  });
  if (!res.ok) return null;
  const u = ((await res.json()) as any)?.users?.[0];
  // an address counts only once its owner has proved it (Google sign-in always has)
  return u?.emailVerified ? asUser(u.localId, u.email) : null;
}

async function askSupabase(token: string): Promise<AiUser | null> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` }
  });
  if (!res.ok) return null;
  const u = (await res.json()) as any;
  return u?.email_confirmed_at || u?.confirmed_at ? asUser(u.id, u.email) : null;
}

export const verifyToken: Verify = async (token) => {
  const now = Date.now();
  const hit = seen.get(token);
  if (hit && hit.until > now) return hit.user;
  const p = payloadOf(token);
  if (!p || (p.exp && p.exp * 1000 < now)) return null;
  const iss = String(p.iss || "");
  let user: AiUser | null = null;
  try {
    if (iss === `https://securetoken.google.com/${(firebaseConfig as any).projectId}`) user = await askFirebase(token);
    else if (iss.startsWith(SUPABASE_URL)) user = await askSupabase(token);
  } catch {
    user = null;
  }
  if (user) {
    if (seen.size > 500) seen.clear();
    seen.set(token, { user, until: Math.min(now + 10 * 60 * 1000, p.exp ? p.exp * 1000 : now + 60000) });
  }
  return user;
};

/* ------------------------------------------------------------------ papers per day */

/** The day in Egypt, where the site's students are: the count starts again at midnight there. */
export const dayOf = (at = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

const countKey = (uid: string, day: string) => `papers:${uid}:${day}`;
const usedOf = async (store: Store, uid: string, day: string) => Math.max(0, parseInt((await store.get(countKey(uid, day))) || "0", 10) || 0);

let secret: string | null = null;
async function secretOf(store: Store) {
  if (secret) return secret;
  let s = await store.get("secret:ticket");
  if (!s) {
    s = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
    await store.put("secret:ticket", s);
  }
  return (secret = s);
}
async function sign(store: Store, text: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(await secretOf(store)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const state = (user: AiUser, used: number) => ({
  admin: user.admin,
  limit: user.admin ? null : PAPERS_PER_DAY,
  used,
  left: user.admin ? null : Math.max(0, PAPERS_PER_DAY - used)
});

/** start: count one paper (or refuse). refund: give it back when the marking failed. status: read. */
export async function paperAction(user: AiUser, store: Store, body: any, now = new Date()): Promise<Response> {
  const day = dayOf(now);
  const used = await usedOf(store, user.uid, day);
  const action = String(body?.action || "status");

  if (action === "start") {
    if (!user.admin && used >= PAPERS_PER_DAY)
      return json(
        { ...state(user, used), reason: "limit", error: `You have marked ${PAPERS_PER_DAY} papers today, which is the daily limit. You can mark more tomorrow.` },
        429
      );
    await store.put(countKey(user.uid, day), String(used + 1), { expirationTtl: 3 * 86400 });
    const nonce = crypto.randomUUID();
    const text = `${user.uid}|${day}|${nonce}|${now.getTime() + TICKET_MS}`;
    return json({ ...state(user, used + 1), ticket: `${text}|${await sign(store, text)}` });
  }

  if (action === "refund") {
    const parts = String(body?.ticket || "").split("|");
    if (parts.length !== 5) return json({ ...state(user, used), error: "Bad ticket" }, 400);
    const [uid, tDay, nonce, exp, sig] = parts;
    const ok = uid === user.uid && Number(exp) > now.getTime() && sig === (await sign(store, parts.slice(0, 4).join("|")));
    if (!ok || (await store.get(`refunded:${nonce}`))) return json({ ...state(user, used), error: "Bad ticket" }, 400);
    await store.put(`refunded:${nonce}`, "1", { expirationTtl: 86400 });
    const before = await usedOf(store, uid, tDay);
    const after = Math.max(0, before - 1);
    await store.put(countKey(uid, tDay), String(after), { expirationTtl: 3 * 86400 });
    return json(state(user, tDay === day ? after : used));
  }

  return json(state(user, used));
}

/* ------------------------------------------------------------------ the gate */

/** Returns a Response to send back at once, or null to let the request through to its route. */
export async function aiGate(request: Request, env: any, pathname: string, verify: Verify = verifyToken): Promise<Response | null> {
  const path = pathname.replace(/\/+$/, "");
  if (!AI_ROUTE.test(path) || request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") return null;

  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const user = token ? await verify(token) : null;
  if (!user) return json({ reason: "signin", error: "Sign in with your Google account to use the AI features." }, 401);

  if (path === "/api/examiner/paper") {
    const store: Store | undefined = env?.USAGE;
    const body = await request.json().catch(() => ({}));
    if (!store) {
      console.warn("[gate] USAGE store is missing: papers are not being counted");
      return json({ admin: user.admin, limit: null, used: 0, left: null });
    }
    return paperAction(user, store, body);
  }
  return null;
}
