/**
 * Multi-tenant isolation guard.
 * Every API call is scoped to a tenant derived from the API key.
 * Tenants are stored by SHA-256 of their API key; raw keys are never persisted.
 */

import { createHash, randomBytes } from "node:crypto";
import { v4 as uuidv4 } from "uuid";
import { db } from "@/lib/db";

export type Tenant = {
  tenant_id: string;
  name: string;
  plan: "starter" | "pro" | "enterprise";
  created_at: string;
  rate_limit_rpm: number;
  read_only: boolean;
};

const DEMO_API_KEY = "pqc_live_demo_key_readonly_1234";
const DEMO: Tenant = {
  tenant_id: "tenant_demo",
  name: "Demo Organization",
  plan: "starter",
  created_at: "2026-01-01T00:00:00Z",
  rate_limit_rpm: 100,
  read_only: true,
};

const memoryTenants = new Map<string, Tenant>();

function hashApiKey(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex");
}

function generateApiKey(): string {
  return `pqc_live_${randomBytes(16).toString("hex")}`;
}

export async function tenantCreate(name: string): Promise<{ tenant: Tenant; apiKey: string }> {
  const apiKey = generateApiKey();
  const tenant: Tenant = {
    tenant_id: `tenant_${uuidv4().replace(/-/g, "").slice(0, 16)}`,
    name,
    plan: "starter",
    created_at: new Date().toISOString(),
    rate_limit_rpm: 100,
    read_only: false,
  };
  const sql = await db();
  if (!sql) {
    memoryTenants.set(hashApiKey(apiKey), tenant);
  } else {
    await sql`INSERT INTO pqc_tenants (tenant_id, name, api_key_hash, plan, created_at, rate_limit_rpm)
      VALUES (${tenant.tenant_id}, ${tenant.name}, ${hashApiKey(apiKey)}, ${tenant.plan},
        ${tenant.created_at}::timestamptz, ${tenant.rate_limit_rpm})`;
  }
  return { tenant, apiKey };
}

export async function tenantFromApiKey(apiKey: string): Promise<Tenant | null> {
  const digest = hashApiKey(apiKey);
  if (digest === hashApiKey(DEMO_API_KEY)) return DEMO;

  const sql = await db();
  if (!sql) return memoryTenants.get(digest) ?? null;

  const rows = await sql`SELECT tenant_id, name, plan, created_at, rate_limit_rpm
    FROM pqc_tenants WHERE api_key_hash = ${digest}`;
  const r = rows[0];
  if (!r) return null;
  return {
    tenant_id: r.tenant_id as string,
    name: r.name as string,
    plan: r.plan as Tenant["plan"],
    created_at: new Date(r.created_at as string).toISOString(),
    rate_limit_rpm: Number(r.rate_limit_rpm),
    read_only: false,
  };
}

// Rate limiting is per serverless instance (sliding window). A shared limiter needs Redis or a DB counter.
const rateLimitCounters = new Map<string, { count: number; windowStart: number }>();

export function tenantCheckRateLimit(tenantId: string, limitRpm: number): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const entry = rateLimitCounters.get(tenantId) ?? { count: 0, windowStart: now };

  if (now - entry.windowStart > windowMs) {
    rateLimitCounters.set(tenantId, { count: 1, windowStart: now });
    return true;
  }

  entry.count++;
  rateLimitCounters.set(tenantId, entry);
  return entry.count <= limitRpm;
}
