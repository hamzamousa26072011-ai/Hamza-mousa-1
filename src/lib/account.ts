/**
 * True only for a real signed-in account whose data is saved to the cloud.
 * Guests and the local sandbox accounts keep everything on this device.
 */
export function isCloudAccount(user?: { uid?: string | null; isAnonymous?: boolean | null } | null): boolean {
  const uid = String(user?.uid ?? "");
  if (!uid || user?.isAnonymous) return false;
  return !/^(local-|guest[-_]?|simulated-|hamza-mousa-master$)/.test(uid) && uid !== "guest";
}
