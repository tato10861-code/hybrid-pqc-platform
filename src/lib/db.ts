import { neon } from "@neondatabase/serverless";

export type Row = Record<string, unknown>;
export type Handle = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Row[]>;

export const databaseConfigured = Boolean(process.env.DATABASE_URL);

let neonHandle: Handle | null = null;
let override: Handle | null = null;
let migration: Promise<void> | null = null;

// Test seam: lets the integration suite point the stores at a real Postgres.
export function setDatabaseForTests(handle: Handle | null): void {
  override = handle;
  migration = null;
}

function resolveHandle(): Handle | null {
  if (override) return override;
  if (!process.env.DATABASE_URL) return null;
  neonHandle ??= neon(process.env.DATABASE_URL) as unknown as Handle;
  return neonHandle;
}

async function migrate(h: Handle): Promise<void> {
  await h`CREATE TABLE IF NOT EXISTS pqc_keys (
        key_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        key_type TEXT NOT NULL,
        algo_suite TEXT NOT NULL,
        state TEXT NOT NULL,
        public_key TEXT NOT NULL,
        encrypted_private_key TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        expires_at TIMESTAMPTZ,
        rotated_at TIMESTAMPTZ,
        revoked_at TIMESTAMPTZ,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb
      )`;
  await h`CREATE INDEX IF NOT EXISTS pqc_keys_tenant_idx ON pqc_keys (tenant_id, created_at DESC)`;
  await h`CREATE TABLE IF NOT EXISTS pqc_tenants (
        tenant_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        api_key_hash TEXT NOT NULL UNIQUE,
        plan TEXT NOT NULL DEFAULT 'starter',
        created_at TIMESTAMPTZ NOT NULL,
        rate_limit_rpm INTEGER NOT NULL DEFAULT 100
      )`;
  await h`CREATE INDEX IF NOT EXISTS pqc_tenants_created_idx ON pqc_tenants (created_at DESC)`;
  await h`CREATE TABLE IF NOT EXISTS pqc_audit_log (
        event_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        actor_id TEXT,
        action TEXT NOT NULL,
        resource_id TEXT,
        outcome TEXT NOT NULL,
        source_ip TEXT,
        user_agent TEXT,
        timestamp TIMESTAMPTZ NOT NULL,
        details JSONB NOT NULL DEFAULT '{}'::jsonb,
        event_hash TEXT,
        prev_hash TEXT
      )`;
  await h`CREATE INDEX IF NOT EXISTS pqc_audit_tenant_idx ON pqc_audit_log (tenant_id, timestamp DESC)`;
  await h`ALTER TABLE pqc_audit_log ADD COLUMN IF NOT EXISTS event_hash TEXT`;
  await h`ALTER TABLE pqc_audit_log ADD COLUMN IF NOT EXISTS prev_hash TEXT`;
  await h`CREATE TABLE IF NOT EXISTS pqc_rate_limits (
    tenant_id TEXT PRIMARY KEY,
    window_start TIMESTAMPTZ NOT NULL,
    hits INTEGER NOT NULL
  )`;
  await h`CREATE TABLE IF NOT EXISTS pqc_policies (
        tenant_id TEXT PRIMARY KEY,
        policy_id TEXT NOT NULL UNIQUE,
        kem_suite TEXT NOT NULL,
        sig_suite TEXT NOT NULL,
        allow_classical_fallback BOOLEAN NOT NULL DEFAULT FALSE,
        rotation_interval_days INTEGER NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      )`;
}

// Preview deployments are intentionally ephemeral: the read-only demo must not
// depend on, migrate, or write to a production database. Production still
// fails closed when DATABASE_URL is missing and always uses the configured DB.
export async function db(): Promise<Handle | null> {
  if (process.env.VERCEL_ENV === "preview") return null;

  const h = resolveHandle();
  if (!h) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("DATABASE_URL is required in production");
    }
    return null;
  }
  migration ??= migrate(h).catch((err) => {
    migration = null;
    throw err;
  });
  await migration;
  return h;
}

export const dbReady = db;
