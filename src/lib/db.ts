import { neon } from "@neondatabase/serverless";

let initialized = false;
let initializing: Promise<void> | null = null;

export const databaseConfigured = Boolean(process.env.DATABASE_URL);
const sql = databaseConfigured ? neon(process.env.DATABASE_URL!) : null;

export async function dbReady(): Promise<typeof sql> {
  if (!sql) return null;
  if (!initialized) {
    initializing ??= (async () => {
      await sql!`CREATE TABLE IF NOT EXISTS pqc_keys (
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
      await sql!`CREATE INDEX IF NOT EXISTS pqc_keys_tenant_idx ON pqc_keys (tenant_id, created_at DESC)`;
      await sql!`CREATE TABLE IF NOT EXISTS pqc_tenants (
        tenant_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        api_key_hash TEXT NOT NULL UNIQUE,
        plan TEXT NOT NULL DEFAULT 'starter',
        created_at TIMESTAMPTZ NOT NULL,
        rate_limit_rpm INTEGER NOT NULL DEFAULT 100
      )`;
      await sql!`CREATE INDEX IF NOT EXISTS pqc_tenants_created_idx ON pqc_tenants (created_at DESC)`;
      await sql!`CREATE TABLE IF NOT EXISTS pqc_audit_log (
        event_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        actor_id TEXT,
        action TEXT NOT NULL,
        resource_id TEXT,
        outcome TEXT NOT NULL,
        source_ip TEXT,
        user_agent TEXT,
        timestamp TIMESTAMPTZ NOT NULL,
        details JSONB NOT NULL DEFAULT '{}'::jsonb
      )`;
      await sql!`CREATE INDEX IF NOT EXISTS pqc_audit_tenant_idx ON pqc_audit_log (tenant_id, timestamp DESC)`;
      await sql!`CREATE TABLE IF NOT EXISTS pqc_policies (
        tenant_id TEXT PRIMARY KEY,
        policy_id TEXT NOT NULL UNIQUE,
        kem_suite TEXT NOT NULL,
        sig_suite TEXT NOT NULL,
        allow_classical_fallback BOOLEAN NOT NULL DEFAULT FALSE,
        rotation_interval_days INTEGER NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      )`;
      initialized = true;
      initializing = null;
    })();
    await initializing;
  }
  return sql;
}

// Route-facing accessor. Returns null only for local development without DATABASE_URL,
// where the stores fall back to process memory. Production fails closed.
export async function db(): Promise<typeof sql> {
  const handle = await dbReady();
  if (!handle && process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required in production");
  }
  return handle;
}
