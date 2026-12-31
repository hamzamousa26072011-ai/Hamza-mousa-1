// Sends the signed-in person's token with every AI request, and talks to the paper counter.
// The server checks the token itself, so nothing here can be faked from the browser.
import { getFirebaseIdToken } from "./classroom";
import { supabase } from "./supabase";

const AI_ROUTE = /^\/api\/(examiner|scholar|gemini|ai)(\/|$)/;
export const SIGN_IN_MESSAGE = "Sign in with your Google account to use the AI features.";

export async function getAiToken(): Promise<string | null> {
  const fb = await getFirebaseIdToken().catch(() => null);
  if (fb) return fb;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || null;
  } catch {
    return null;
  }
}

let installed = false;
/** Wraps fetch once so every call to an AI route carries the token. */
export function installAiAuth() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const plain = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(raw, window.location.href);
      if (url.origin === window.location.origin && AI_ROUTE.test(url.pathname)) {
        const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        if (!headers.has("Authorization")) {
          const token = await getAiToken();
          if (token) headers.set("Authorization", `Bearer ${token}`);
        }
        return plain(input, { ...init, headers });
      }
    } catch {
      /* fall through to the plain request */
    }
    return plain(input, init);
  };
}

export interface PaperQuota {
  admin: boolean;
  limit: number | null;
  used: number;
  left: number | null;
  ticket?: string;
}

/** An error the person fixes by signing in or waiting for tomorrow, not by trying again. */
export class PaperStop extends Error {
  constructor(message: string, public reason: "signin" | "limit", public quota?: PaperQuota) {
    super(message);
  }
}

async function paper(body: Record<string, unknown>): Promise<PaperQuota> {
  const res = await fetch("/api/examiner/paper", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const j: any = await res.json().catch(() => ({}));
  if (res.status === 401) throw new PaperStop(j.error || SIGN_IN_MESSAGE, "signin");
  if (res.status === 429 && j.reason === "limit") throw new PaperStop(j.error, "limit", j);
  if (!res.ok) throw new Error(j.error || `The paper counter answered with an error (${res.status}).`);
  return j;
}

export const paperStatus = () => paper({ action: "status" });
export const paperStart = () => paper({ action: "start" });
export const paperRefund = (ticket: string) => paper({ action: "refund", ticket }).catch(() => null);
