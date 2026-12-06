/**
 * Immutable security audit log.
 * No secrets, keys, or plaintext sensitive data are ever stored here.
 */

import { createHash } from "node:crypto";
import { v4 as uuidv4 } from "uuid";
import { db } from "@/lib/db";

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
  actor_id: string | null;    // truncated SHA-256 of the API key (never the raw key)
  action: AuditAction;
  resource_id: string | null; // key_id, policy_id, etc.
  outcome: "success" | "failure";
  source_ip: string | null;
  user_agent: string | null;
  timestamp: string;
  details: Record<string, string | number | boolean>;
};

type AuditInput = Omit<AuditEntry, "event_id" | "timestamp" | "actor_id"> & {
  api_key?: string;
  actor_id?: string | null;
};

const memoryLog: AuditEntry[] = [];
const MEMORY_CAP = 10_000;

function actorFromApiKey(apiKey: string): string {
  return `sha256:${createHash("sha256").update(apiKey).digest("hex").slice(0, 16)}`;
}

export async function auditLog(entry: AuditInput): Promise<AuditEntry> {
  const { api_key, actor_id = null, ...rest } = entry;
  const event: AuditEntry = {
    ...rest,
    event_id: `evt_${uuidv4().replace(/-/g, "").slice(0, 20)}`,
    actor_id: api_key ? actorFromApiKey(api_key) : actor_id,
    timestamp: new Date().toISOString(),
  };

  const sql = await db();
  if (!sql) {
    memoryLog.push(event);
    if (memoryLog.length > MEMORY_CAP) memoryLog.shift();
    return event;
  }
  await sql`INSERT INTO pqc_audit_log
    (event_id, tenant_id, actor_id, action, resource_id, outcome, source_ip, user_agent, timestamp, details)
    VALUES (${event.event_id}, ${event.tenant_id}, ${event.actor_id}, ${event.action}, ${event.resource_id},
      ${event.outcome}, ${event.source_ip}, ${event.user_agent}, ${event.timestamp}::timestamptz,
      ${JSON.stringify(event.details)}::jsonb)`;
  return event;
}

function fromRow(r: Record<string, unknown>): AuditEntry {
  return {
    event_id: r.event_id as string,
    tenant_id: r.tenant_id as string,
    actor_id: (r.actor_id as string | null) ?? null,
    action: r.action as AuditAction,
    resource_id: (r.resource_id as string | null) ?? null,
    outcome: r.outcome as "success" | "failure",
    source_ip: (r.source_ip as string | null) ?? null,
    user_agent: (r.user_agent as string | null) ?? null,
    timestamp: new Date(r.timestamp as string).toISOString(),
    details: (r.details ?? {}) as AuditEntry["details"],
  };
}

export async function auditQuery(opts: {
  tenant_id: string;
  action?: AuditAction;
  resource_id?: string;
  limit?: number;
  offset?: number;
}): Promise<{ items: AuditEntry[]; total: number }> {
  const limit = Math.min(opts.limit ?? 50, 200);
  const offset = opts.offset ?? 0;
  const sql = await db();

  if (!sql) {
    let filtered = memoryLog.filter((e) => e.tenant_id === opts.tenant_id);
    if (opts.action) filtered = filtered.filter((e) => e.action === opts.action);
    if (opts.resource_id) filtered = filtered.filter((e) => e.resource_id === opts.resource_id);
    filtered.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return { items: filtered.slice(offset, offset + limit), total: filtered.length };
  }

  const action = opts.action ?? null;
  const resourceId = opts.resource_id ?? null;
  const rows = await sql`SELECT * FROM pqc_audit_log
    WHERE tenant_id = ${opts.tenant_id}
      AND (${action}::text IS NULL OR action = ${action})
      AND (${resourceId}::text IS NULL OR resource_id = ${resourceId})
    ORDER BY timestamp DESC
    LIMIT ${limit} OFFSET ${offset}`;
  const [count] = await sql`SELECT COUNT(*)::int AS total FROM pqc_audit_log
    WHERE tenant_id = ${opts.tenant_id}
      AND (${action}::text IS NULL OR action = ${action})
      AND (${resourceId}::text IS NULL OR resource_id = ${resourceId})`;
  return { items: rows.map(fromRow), total: Number(count.total) };
}

export async function auditStats(tenantId: string): Promise<{
  total: number;
  by_action: Record<string, number>;
  failures_24h: number;
}> {
  const sql = await db();
  if (!sql) {
    const entries = memoryLog.filter((e) => e.tenant_id === tenantId);
    const cutoff = new Date(Date.now() - 86_400_000).toISOString();
    const by_action: Record<string, number> = {};
    let failures_24h = 0;
    for (const e of entries) {
      by_action[e.action] = (by_action[e.action] ?? 0) + 1;
      if (e.outcome === "failure" && e.timestamp > cutoff) failures_24h++;
    }
    return { total: entries.length, by_action, failures_24h };
  }

  const actions = await sql`SELECT action, COUNT(*)::int AS n FROM pqc_audit_log
    WHERE tenant_id = ${tenantId} GROUP BY action`;
  const [failures] = await sql`SELECT COUNT(*)::int AS n FROM pqc_audit_log
    WHERE tenant_id = ${tenantId} AND outcome = 'failure'
      AND timestamp > NOW() - INTERVAL '24 hours'`;
  const by_action: Record<string, number> = {};
  let total = 0;
  for (const row of actions) {
    by_action[row.action as string] = Number(row.n);
    total += Number(row.n);
  }
  return { total, by_action, failures_24h: Number(failures.n) };
}
