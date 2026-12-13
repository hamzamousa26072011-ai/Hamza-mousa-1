import { createClient, type User as SupabaseUser } from "@supabase/supabase-js";

/** Public project URL and publishable key. Both are safe to ship in the browser. */
const SUPABASE_URL = "https://qyzhbxlykgnnnwkawuhz.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_oRY3fIRvW0D2Q3rA42-gwA_xEe0x-y9";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

/** The shape the rest of the app already uses for a signed-in person. */
export const toAppUser = (u: SupabaseUser) => {
  const meta: any = u.user_metadata || {};
  return {
    uid: u.id,
    email: u.email || "",
    displayName: meta.full_name || meta.name || (u.email ? u.email.split("@")[0] : "Student"),
    photoURL: meta.avatar_url || meta.picture || null,
    emailVerified: true,
    isAnonymous: false,
    providerData: [{ providerId: "google.com" }],
    authProvider: "supabase"
  };
};

/** Sends the person to Google, then back to this page signed in. */
export const supabaseGoogleSignIn = async () => {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin + window.location.pathname }
  });
  if (error) throw error;
};

/** If a Supabase session exists, keep the app's local user record in step with it. */
export const syncSupabaseSession = async (): Promise<boolean> => {
  const { data } = await supabase.auth.getSession();
  const u = data.session?.user;
  if (!u) return false;
  localStorage.setItem("ENGEZ_SIMULATED_USER", JSON.stringify(toAppUser(u)));
  localStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
  return true;
};

/* ------------------------------------------------------------------ data sync
   Signed-in Google users keep their data in the public.user_data table, one row
   per kind of data. Row-level security lets each person see only their own rows. */

const SYNCED_KEYS = ["WORKSPACE", "APPS", "HABITS", "EXAMS", "FRIENDS"] as const;

const isSupabaseUid = (uid: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid);

/** Saves one kind of data for a Supabase user. Anyone else is ignored. */
export const pushUserData = async (uid: string, kind: (typeof SYNCED_KEYS)[number], value: unknown) => {
  if (!isSupabaseUid(uid)) return;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session || data.session.user.id !== uid) return;
    const { error } = await supabase
      .from("user_data")
      .upsert({ user_id: uid, key: kind, value, updated_at: new Date().toISOString() }, { onConflict: "user_id,key" });
    if (error) console.warn("Cloud save notice:", error.message);
  } catch (e) {
    console.warn("Cloud save notice:", e);
  }
};

/** Copies a Supabase user's saved data into local storage so the usual loaders find it. */
export const pullUserData = async (uid: string): Promise<boolean> => {
  if (!isSupabaseUid(uid)) return false;
  try {
    const { data, error } = await supabase.from("user_data").select("key,value").eq("user_id", uid);
    if (error || !data) return false;
    for (const row of data) {
      if ((SYNCED_KEYS as readonly string[]).includes(row.key)) {
        localStorage.setItem(`ENGEZ_USER_${row.key}_${uid}`, JSON.stringify(row.value));
      }
    }
    return data.length > 0;
  } catch (e) {
    console.warn("Cloud load notice:", e);
    return false;
  }
};
