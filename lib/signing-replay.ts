import crypto from "crypto";

const claimed = new Set<string>();

/** Stable id for a signing token. Claiming is synchronous so two requests cannot both pass. */
export function signatureReplayKey(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Returns true the first time a token is claimed and false on every replay.
 * Call this only after the archive write has succeeded, and before notification.
 */
export function claimSignatureOnce(token: string): boolean {
  const key = signatureReplayKey(token);
  if (claimed.has(key)) return false;
  claimed.add(key);
  return true;
}

export function resetSignatureReplayForTests(): void {
  claimed.clear();
}
