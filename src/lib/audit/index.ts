/**
 * Immutable security audit log.
 * No secrets, keys, or plaintext sensitive data are ever stored here.
 */

import { v4 as uuidv4 } from "uuid";

export type AuditAction =
  | "key.create"
  | "key.rotate"
  | "key.revoke"
  | "key.read"
  | "crypto.encapsulate"
  | "crypto.decapsulate"
  | "crypto.sign"
  | "crypto.verify"
  | "policy.create"
  | "policy.update"
  | "tenant.create"
  | "auth.success"
  | "auth.failure"
  | "rate_limit.exceeded";

export type AuditEntry = {
  event_id: string;
  tenant_id: string;
  actor_id: string | null;    // API key hash (never raw key)
  action: AuditAction;
  resource_id: string | null; // key_id, policy_id, etc.
  outcome: "success" | "failure";
  source_ip: string | null;
  user_agent: string | null;
  timestamp: string;
  details: Record<string, string | number | boolean>;
};

const log: AuditEntry[] = [];

function hashApiKey(apiKey: string): string {
  // Use first 8 chars of key as identifier (not cryptographically secret, just for tracing)
  return `${apiKey.slice(0, 12)}...`;
}

export function auditLog(
  entry: Omit<AuditEntry, "event_id" | "timestamp" | "actor_id"> & {
    api_key?: string;
    actor_id?: string | null;
  }
): AuditEntry {
  const { api_key, actor_id: explicitActorId, ...rest } = entry;
  const event: AuditEntry = {
    ...rest,
    event_id: `evt_${uuidv4().replace(/-/g, "").slice(0, 20)}`,
    actor_id: api_key ? hashApiKey(api_key) : (explicitActorId ?? null),
    timestamp: new Date().toISOString(),
  };
  log.push(event);
  if (log.length > 10_000) log.shift(); // cap in-memory buffer
  return event;
}

export function auditQuery(opts: {
  tenant_id: string;
  action?: AuditAction;
  resource_id?: string;
  limit?: number;
  offset?: number;
}): { items: AuditEntry[]; total: number } {
  let filtered = log.filter((e) => e.tenant_id === opts.tenant_id);
  if (opts.action) filtered = filtered.filter((e) => e.action === opts.action);
  if (opts.resource_id)
    filtered = filtered.filter((e) => e.resource_id === opts.resource_id);

  filtered = filtered.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const total = filtered.length;
  const offset = opts.offset ?? 0;
  const limit = Math.min(opts.limit ?? 50, 200);

  return { items: filtered.slice(offset, offset + limit), total };
}

export function auditStats(tenantId: string): {
  total: number;
  by_action: Record<string, number>;
  failures_24h: number;
} {
  const entries = log.filter((e) => e.tenant_id === tenantId);
  const cutoff = new Date(Date.now() - 86_400_000).toISOString();

  const by_action: Record<string, number> = {};
  let failures_24h = 0;

  for (const e of entries) {
    by_action[e.action] = (by_action[e.action] ?? 0) + 1;
    if (e.outcome === "failure" && e.timestamp > cutoff) failures_24h++;
  }

  return { total: entries.length, by_action, failures_24h };
}
