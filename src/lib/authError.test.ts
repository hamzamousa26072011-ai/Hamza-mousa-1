import test from "node:test";
import assert from "node:assert/strict";
import { classifyGoogleAuthError, isExpectedGoogleAuthError } from "./authError";

test("classifies auth/unauthorized-domain as an expected handled state with detected hostname", () => {
  const err = Object.assign(new Error("Firebase: Error (auth/unauthorized-domain)."), {
    code: "auth/unauthorized-domain",
  });
  const result = classifyGoogleAuthError(err, "ais-dev-example.europe-west2.run.app");
  assert.equal(result.kind, "unauthorized-domain");
  assert.equal(result.unauthorizedDomain, "ais-dev-example.europe-west2.run.app");
  assert.equal(result.isExpectedHandledState, true);
  assert.equal(isExpectedGoogleAuthError(err), true);
});

test("classifies popup-closed-by-user cleanly", () => {
  const err = Object.assign(new Error("Firebase: Error (auth/popup-closed-by-user)."), {
    code: "auth/popup-closed-by-user",
  });
  const result = classifyGoogleAuthError(err, "localhost");
  assert.equal(result.kind, "popup-closed");
  assert.equal(result.unauthorizedDomain, null);
  assert.equal(result.isExpectedHandledState, true);
});

test("classifies unexpected errors as non-expected states", () => {
  const err = new Error("Unexpected network failure");
  const result = classifyGoogleAuthError(err, "localhost");
  assert.equal(result.kind, "unknown");
  assert.equal(result.isExpectedHandledState, false);
  assert.equal(isExpectedGoogleAuthError(err), false);
});
