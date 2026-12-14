export type GoogleAuthErrorKind =
  | "popup-closed"
  | "popup-blocked"
  | "unauthorized-domain"
  | "operation-not-allowed"
  | "account-exists"
  | "unknown";

export interface ClassifiedGoogleAuthError {
  kind: GoogleAuthErrorKind;
  code: string;
  message: string;
  unauthorizedDomain: string | null;
  /** True when the error is an expected, handled auth state (e.g. popup closed, unauthorized preview domain) that should not spam console.error. */
  isExpectedHandledState: boolean;
}

const EXPECTED_HANDLED_CODES = new Set([
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/popup-blocked",
  "auth/unauthorized-domain",
  "auth/operation-not-allowed",
]);

export function isExpectedGoogleAuthError(err: unknown): boolean {
  const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code?: unknown }).code || "") : "";
  const msg = err instanceof Error ? err.message : String(err || "");
  if (EXPECTED_HANDLED_CODES.has(code)) return true;
  return (
    msg.includes("popup-closed-by-user") ||
    msg.includes("cancelled-popup-request") ||
    msg.includes("popup-blocked") ||
    msg.includes("unauthorized-domain") ||
    msg.includes("operation-not-allowed")
  );
}

export function classifyGoogleAuthError(
  err: unknown,
  currentHostname = "engeznafsak.com"
): ClassifiedGoogleAuthError {
  const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code?: unknown }).code || "") : "";
  const msg = err instanceof Error ? err.message : String(err || "");

  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || msg.includes("popup-closed-by-user") || msg.includes("cancelled-popup-request")) {
    return {
      kind: "popup-closed",
      code: code || "auth/popup-closed-by-user",
      message: "Google Sign-In window was closed. Please try again when ready.",
      unauthorizedDomain: null,
      isExpectedHandledState: true,
    };
  }

  if (code === "auth/popup-blocked" || msg.includes("popup-blocked")) {
    return {
      kind: "popup-blocked",
      code: code || "auth/popup-blocked",
      message: "Popups were blocked by your browser. Please allow popups for this site, or sign in using Email below.",
      unauthorizedDomain: null,
      isExpectedHandledState: true,
    };
  }

  if (code === "auth/unauthorized-domain" || msg.includes("unauthorized-domain")) {
    const hostname = currentHostname || "engeznafsak.com";
    return {
      kind: "unauthorized-domain",
      code: code || "auth/unauthorized-domain",
      message: `DOMAIN_UNAUTHORIZED:${hostname}`,
      unauthorizedDomain: hostname,
      isExpectedHandledState: true,
    };
  }

  if (code === "auth/operation-not-allowed" || msg.includes("operation-not-allowed")) {
    return {
      kind: "operation-not-allowed",
      code: code || "auth/operation-not-allowed",
      message: "Google Sign-In provider is not enabled yet in Firebase Authentication Console. You can sign in using Email below.",
      unauthorizedDomain: null,
      isExpectedHandledState: true,
    };
  }

  if (code === "auth/account-exists-with-different-credential") {
    return {
      kind: "account-exists",
      code,
      message: "An account already exists with this email address. Please sign in using your email and password below.",
      unauthorizedDomain: null,
      isExpectedHandledState: true,
    };
  }

  return {
    kind: "unknown",
    code,
    message: msg || "Could not complete Google Sign-In. You can also sign in with Email below.",
    unauthorizedDomain: null,
    isExpectedHandledState: false,
  };
}
