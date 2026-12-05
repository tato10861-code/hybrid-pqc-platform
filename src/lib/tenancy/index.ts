/**
 * Multi-tenant isolation guard.
 * Every API call is scoped to a tenant derived from the API key.
 */

import { v4 as uuidv4 } from "uuid";
import { randomBytes } from "@noble/hashes/utils.js";
import { createHash } from "node:crypto";

export type Tenant = {
  tenant_id: string;
  name: string;
  api_key: string;      // mem_live_<32-char-hex>
  plan: "starter" | "pro" | "enterprise";
  created_at: string;
  rate_limit_rpm: number;
};

// In-memory store (production: Neon PostgreSQL)
const tenantByKeyHash = new Map<string, Tenant>();
const tenantById = new Map<string, Tenant>();

function hashApiKey(apiKey: string): string {
  return createHash("sha256").update(apiKey, "utf8").digest("hex");
}

function generateApiKey(): string {
  const hex = Buffer.from(randomBytes(16)).toString("hex");
  return `pqc_live_${hex}`;
}

// Seed a demo tenant
const DEMO: Tenant = {
  tenant_id: "tenant_demo",
  name: "Demo Organization",
  api_key: "pqc_live_demo_key_readonly_1234",
  plan: "starter",
  created_at: "2026-01-01T00:00:00Z",
  rate_limit_rpm: 100,
};
tenantByKeyHash.set(hashApiKey(DEMO.api_key), DEMO);
tenantById.set(DEMO.tenant_id, DEMO);

export function tenantCreate(name: string): Tenant {
  const tenant: Tenant = {
    tenant_id: `tenant_${uuidv4().replace(/-/g, "").slice(0, 16)}`,
    name,
    api_key: generateApiKey(),
    plan: "starter",
    created_at: new Date().toISOString(),
    rate_limit_rpm: 100,
  };
  tenantByKeyHash.set(hashApiKey(tenant.api_key), tenant);
  tenantById.set(tenant.tenant_id, tenant);
  return tenant;
}

export function tenantFromApiKey(apiKey: string): Tenant | null {
  return tenantByKeyHash.get(hashApiKey(apiKey)) ?? null;
}

export function tenantFromId(tenantId: string): Tenant | null {
  return tenantById.get(tenantId) ?? null;
}

export function tenantList(): Tenant[] {
  return Array.from(tenantById.values()).sort(
    (a, b) => b.created_at.localeCompare(a.created_at)
  );
}

// Rate limiting (simple in-memory sliding window per tenant)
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
