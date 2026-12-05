import { v4 as uuidv4 } from "uuid";
import { randomBytes } from "@noble/hashes/utils.js";
import { createHash } from "node:crypto";
import { dbReady } from "@/lib/db";

export type Tenant = { tenant_id: string; name: string; api_key: string; plan: "starter" | "pro" | "enterprise"; created_at: string; rate_limit_rpm: number };
const tenantByKeyHash = new Map<string, Tenant>();
const tenantById = new Map<string, Tenant>();
function hashApiKey(apiKey: string) { return createHash("sha256").update(apiKey, "utf8").digest("hex"); }
function generateApiKey() { return `pqc_live_${Buffer.from(randomBytes(24)).toString("hex")}`; }
function demoTenant(): Tenant { return { tenant_id: "tenant_demo", name: "Demo Organization", api_key: process.env.DEMO_API_KEY ?? "pqc_live_demo_key_readonly_1234", plan: "starter", created_at: "2026-01-01T00:00:00Z", rate_limit_rpm: 100 }; }
function rowToTenant(row: Record<string, unknown>, apiKey = "") { return { tenant_id: String(row.tenant_id), name: String(row.name), api_key: apiKey, plan: row.plan as Tenant["plan"], created_at: new Date(String(row.created_at)).toISOString(), rate_limit_rpm: Number(row.rate_limit_rpm) } as Tenant; }

export async function tenantCreate(name: string): Promise<Tenant> {
  const tenant: Tenant = { tenant_id: `tenant_${uuidv4().replace(/-/g, "").slice(0, 16)}`, name, api_key: generateApiKey(), plan: "starter", created_at: new Date().toISOString(), rate_limit_rpm: 100 };
  const sql = await dbReady();
  if (sql) await sql`INSERT INTO pqc_tenants (tenant_id,name,api_key_hash,plan,created_at,rate_limit_rpm) VALUES (${tenant.tenant_id},${tenant.name},${hashApiKey(tenant.api_key)},${tenant.plan},${tenant.created_at},${tenant.rate_limit_rpm})`;
  else { tenantByKeyHash.set(hashApiKey(tenant.api_key), tenant); tenantById.set(tenant.tenant_id, tenant); }
  return tenant;
}

export async function tenantFromApiKey(apiKey: string): Promise<Tenant | null> {
  const sql = await dbReady();
  if (sql) {
    const demo = demoTenant();
    if (apiKey === demo.api_key) {
      await sql`INSERT INTO pqc_tenants (tenant_id,name,api_key_hash,plan,created_at,rate_limit_rpm) VALUES (${demo.tenant_id},${demo.name},${hashApiKey(demo.api_key)},${demo.plan},${demo.created_at},${demo.rate_limit_rpm}) ON CONFLICT (tenant_id) DO NOTHING`;
    }
    const rows = await sql`SELECT * FROM pqc_tenants WHERE api_key_hash=${hashApiKey(apiKey)} LIMIT 1`;
    return rows[0] ? rowToTenant(rows[0] as Record<string, unknown>, apiKey) : null;
  }
  if (!tenantByKeyHash.size) { const demo = demoTenant(); tenantByKeyHash.set(hashApiKey(demo.api_key), demo); tenantById.set(demo.tenant_id, demo); }
  return tenantByKeyHash.get(hashApiKey(apiKey)) ?? null;
}

export async function tenantFromId(tenantId: string): Promise<Tenant | null> { const sql = await dbReady(); if (sql) { const rows = await sql`SELECT * FROM pqc_tenants WHERE tenant_id=${tenantId} LIMIT 1`; return rows[0] ? rowToTenant(rows[0] as Record<string, unknown>) : null; } return tenantById.get(tenantId) ?? null; }
export async function tenantList(): Promise<Tenant[]> { const sql = await dbReady(); if (sql) { const rows = await sql`SELECT * FROM pqc_tenants ORDER BY created_at DESC`; return rows.map((r) => rowToTenant(r as Record<string, unknown>)); } return Array.from(tenantById.values()).sort((a, b) => b.created_at.localeCompare(a.created_at)); }

const rateLimitCounters = new Map<string, { count: number; windowStart: number }>();
export function tenantCheckRateLimit(tenantId: string, limitRpm: number) { const now = Date.now(); const entry = rateLimitCounters.get(tenantId) ?? { count: 0, windowStart: now }; if (now - entry.windowStart > 60_000) { rateLimitCounters.set(tenantId, { count: 1, windowStart: now }); return true; } entry.count++; rateLimitCounters.set(tenantId, entry); return entry.count <= limitRpm; }
