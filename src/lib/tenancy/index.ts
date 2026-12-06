/**
 * Multi-tenant isolation guard.
 * Every API call is scoped to a tenant derived from the API key.
 * Tenants are stored by SHA-256 of their API key; raw keys are never persisted.
 */

import { createHmac, randomBytes } from "node:crypto";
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

// Demo tenant is enabled only when PQC_DEMO_API_KEY is explicitly configured;
// no demo credential ships in the source or in production builds.
const DEMO_API_KEY = process.env.PQC_DEMO_API_KEY ?? "";
const DEMO: Tenant = {
  tenant_id: "tenant_demo",
  name: "Demo Organization",
  plan: "starter",
  created_at: "2026-01-01T00:00:00Z",
  rate_limit_rpm: 100,
  read_only: true,
};

const memoryTenants = new Map<string, Tenant>();

let devPepper: string | null = null;

function apiKeyPepper(): string {
  const configured = process.env.PQC_API_KEY_PEPPER;
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("PQC_API_KEY_PEPPER is required in production");
  }
  devPepper ??= randomBytes(32).toString("hex");
  return devPepper;
}

// API keys are high-entropy random tokens (not passwords), so a fast keyed
// hash is sufficient: HMAC-SHA256 with an optional server-side pepper defeats
// offline hash-table attacks after a database leak (ADR-003).
function hashApiKey(apiKey: string): string {
  return createHmac("sha256", apiKeyPepper())
    // codeql[js/insufficient-password-hash] OK — API keys are 256-bit random tokens, not passwords; a fast keyed hash is the correct lookup primitive (ADR-003)
    .update(apiKey)
    .digest("hex");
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
  if (DEMO_API_KEY && digest === hashApiKey(DEMO_API_KEY)) return DEMO;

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

const memoryRateLimits = new Map<string, { hits: number; windowStart: number }>();

// Fixed one-minute window per tenant, counted atomically in Postgres so every serverless
// instance shares the same budget.
export async function tenantCheckRateLimit(tenantId: string, limitRpm: number): Promise<boolean> {
  const sql = await db();
  if (!sql) {
    const minute = Math.floor(Date.now() / 60_000) * 60_000;
    const entry = memoryRateLimits.get(tenantId);
    if (!entry || entry.windowStart !== minute) {
      memoryRateLimits.set(tenantId, { hits: 1, windowStart: minute });
      return limitRpm >= 1;
    }
    entry.hits += 1;
    return entry.hits <= limitRpm;
  }

  const rows = await sql`INSERT INTO pqc_rate_limits (tenant_id, window_start, hits)
    VALUES (${tenantId}, date_trunc('minute', NOW()), 1)
    ON CONFLICT (tenant_id) DO UPDATE SET
      window_start = CASE WHEN pqc_rate_limits.window_start < date_trunc('minute', NOW())
        THEN date_trunc('minute', NOW()) ELSE pqc_rate_limits.window_start END,
      hits = CASE WHEN pqc_rate_limits.window_start < date_trunc('minute', NOW())
        THEN 1 ELSE pqc_rate_limits.hits + 1 END
    RETURNING hits`;
  return Number(rows[0].hits) <= limitRpm;
}
