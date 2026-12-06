/**
 * Rotation policy predicates for key versions.
 * Pure functions over KeyVersion so they are unit-testable without a database.
 */

import type { KeyVersion } from "./key-store.ts";

const DAY_MS = 86_400_000;

export function kmsKeyIsExpired(kv: KeyVersion, now = new Date()): boolean {
  if (!kv.expires_at) return false;
  return new Date(kv.expires_at) < now;
}

/**
 * A key is due for rotation when it has expired, or when it has been active
 * longer than the tenant policy's rotation_interval_days (null interval disables
 * age-based rotation — expiry still applies).
 */
export function keyIsDueForRotation(
  kv: KeyVersion,
  intervalDays: number | null,
  now = new Date()
): boolean {
  if (kv.state !== "active") return false;
  if (kmsKeyIsExpired(kv, now)) return true;
  if (!intervalDays || intervalDays <= 0) return false;
  const ageMs = now.getTime() - new Date(kv.created_at).getTime();
  return ageMs > intervalDays * DAY_MS;
}
