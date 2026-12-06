/**
 * Key Management Service with a full state machine, backed by Neon PostgreSQL.
 * State machine: active → verify_only → revoked | retired
 */

import { v4 as uuidv4 } from "uuid";
import { db } from "@/lib/db";
import { openSecret, sealSecret } from "@/lib/kms/envelope";
import { keyIsDueForRotation } from "@/lib/kms/rotation";
import { policyGet } from "@/lib/policy";
import {
  hybridKemGenerateKeyPair,
  hybridSigGenerateKeyPair,
  serializePublicKey,
  serializePrivateKey,
  serializeSigPublicKey,
  serializeSigPrivateKey,
  type AlgoSuiteId,
} from "@/lib/crypto";

export type KeyState = "active" | "verify_only" | "revoked" | "retired";
export type KeyType = "kem" | "sig";

export type KeyVersion = {
  key_id: string;
  tenant_id: string;
  key_type: KeyType;
  algo_suite: AlgoSuiteId;
  state: KeyState;
  public_key: string;        // base64url encoded
  encrypted_private_key: string; // AES-256-GCM sealed, see kms/envelope.ts
  created_at: string;
  expires_at: string | null;
  rotated_at: string | null;
  revoked_at: string | null;
  metadata: Record<string, string>;
};

export type CreateKeyOptions = {
  tenant_id: string;
  key_type: KeyType;
  algo_suite: AlgoSuiteId;
  ttl_days?: number;
  metadata?: Record<string, string>;
};

// Process memory is used only when DATABASE_URL is unset in development (see db.ts).
const memoryKeys = new Map<string, KeyVersion>();

function envelopeAad(tenantId: string, keyId: string): string {
  return `${tenantId}:${keyId}`;
}

const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string).toISOString());

function fromRow(r: Record<string, unknown>): KeyVersion {
  return {
    key_id: r.key_id as string,
    tenant_id: r.tenant_id as string,
    key_type: r.key_type as KeyType,
    algo_suite: r.algo_suite as AlgoSuiteId,
    state: r.state as KeyState,
    public_key: r.public_key as string,
    encrypted_private_key: r.encrypted_private_key as string,
    created_at: iso(r.created_at) as string,
    expires_at: iso(r.expires_at),
    rotated_at: iso(r.rotated_at),
    revoked_at: iso(r.revoked_at),
    metadata: (r.metadata ?? {}) as Record<string, string>,
  };
}

async function insertKey(kv: KeyVersion): Promise<void> {
  const sql = await db();
  if (!sql) {
    memoryKeys.set(kv.key_id, kv);
    return;
  }
  await sql`INSERT INTO pqc_keys (key_id, tenant_id, key_type, algo_suite, state, public_key,
      encrypted_private_key, created_at, expires_at, rotated_at, revoked_at, metadata)
    VALUES (${kv.key_id}, ${kv.tenant_id}, ${kv.key_type}, ${kv.algo_suite}, ${kv.state}, ${kv.public_key},
      ${kv.encrypted_private_key}, ${kv.created_at}::timestamptz, ${kv.expires_at}::timestamptz,
      ${kv.rotated_at}::timestamptz, ${kv.revoked_at}::timestamptz, ${JSON.stringify(kv.metadata)}::jsonb)`;
}

async function loadKey(keyId: string, tenantId: string): Promise<KeyVersion | null> {
  const sql = await db();
  if (!sql) {
    const kv = memoryKeys.get(keyId);
    return kv && kv.tenant_id === tenantId ? kv : null;
  }
  const rows = await sql`SELECT * FROM pqc_keys WHERE key_id = ${keyId} AND tenant_id = ${tenantId}`;
  return rows[0] ? fromRow(rows[0]) : null;
}

async function saveKeyState(kv: KeyVersion): Promise<void> {
  const sql = await db();
  if (!sql) {
    memoryKeys.set(kv.key_id, kv);
    return;
  }
  await sql`UPDATE pqc_keys SET state = ${kv.state}, rotated_at = ${kv.rotated_at}::timestamptz,
      revoked_at = ${kv.revoked_at}::timestamptz, metadata = ${JSON.stringify(kv.metadata)}::jsonb
    WHERE key_id = ${kv.key_id} AND tenant_id = ${kv.tenant_id}`;
}

export async function kmsCreateKey(opts: CreateKeyOptions): Promise<KeyVersion> {
  const keyId = `key_${uuidv4().replace(/-/g, "")}`;
  const now = new Date();
  const ttlDays = opts.ttl_days ?? (await policyGet(opts.tenant_id))?.rotation_interval_days;
  const expiresAt = ttlDays
    ? new Date(now.getTime() + ttlDays * 86_400_000).toISOString()
    : null;

  let publicKey: string;
  let privateKey: string;

  if (opts.algo_suite === "hybrid-kem-x25519-mlkem768") {
    const kp = hybridKemGenerateKeyPair();
    publicKey = serializePublicKey(kp.publicKey);
    privateKey = serializePrivateKey(kp.secretKey);
  } else {
    const kp = hybridSigGenerateKeyPair();
    publicKey = serializeSigPublicKey(kp.publicKey);
    privateKey = serializeSigPrivateKey(kp.secretKey);
  }

  const kv: KeyVersion = {
    key_id: keyId,
    tenant_id: opts.tenant_id,
    key_type: opts.key_type,
    algo_suite: opts.algo_suite,
    state: "active",
    public_key: publicKey,
    encrypted_private_key: sealSecret(privateKey, envelopeAad(opts.tenant_id, keyId)),
    created_at: now.toISOString(),
    expires_at: expiresAt,
    rotated_at: null,
    revoked_at: null,
    metadata: opts.metadata ?? {},
  };

  await insertKey(kv);
  return kv;
}

export async function kmsGetKey(keyId: string, tenantId: string): Promise<KeyVersion | null> {
  return loadKey(keyId, tenantId);
}

export async function kmsGetPrivateKey(keyId: string, tenantId: string): Promise<string | null> {
  const kv = await loadKey(keyId, tenantId);
  if (!kv) return null;
  if (kv.state === "revoked" || kv.state === "retired") return null;
  return openSecret(kv.encrypted_private_key, envelopeAad(tenantId, keyId));
}

export async function kmsListKeys(tenantId: string): Promise<KeyVersion[]> {
  const sql = await db();
  if (!sql) {
    return [...memoryKeys.values()]
      .filter((k) => k.tenant_id === tenantId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  const rows = await sql`SELECT * FROM pqc_keys WHERE tenant_id = ${tenantId} ORDER BY created_at DESC`;
  return rows.map(fromRow);
}

export async function kmsRotateKey(keyId: string, tenantId: string): Promise<{
  oldKey: KeyVersion;
  newKey: KeyVersion;
}> {
  const old = await loadKey(keyId, tenantId);
  if (!old) throw new Error(`Key ${keyId} not found`);
  if (old.state !== "active") throw new Error("Only active keys can be rotated");

  // Create the replacement before demoting the old key, so a failure cannot leave the tenant without an active key.
  const newKey = await kmsCreateKey({
    tenant_id: tenantId,
    key_type: old.key_type,
    algo_suite: old.algo_suite,
    metadata: { ...old.metadata, rotated_from: keyId },
  });

  const oldKey: KeyVersion = {
    ...old,
    state: "verify_only",
    rotated_at: new Date().toISOString(),
  };
  await saveKeyState(oldKey);
  return { oldKey, newKey };
}

export async function kmsRevokeKey(keyId: string, tenantId: string, reason: string): Promise<KeyVersion> {
  const kv = await loadKey(keyId, tenantId);
  if (!kv) throw new Error(`Key ${keyId} not found`);
  if (kv.state === "revoked") throw new Error("Key already revoked");

  const updated: KeyVersion = {
    ...kv,
    state: "revoked",
    revoked_at: new Date().toISOString(),
    metadata: { ...kv.metadata, revocation_reason: reason },
  };
  await saveKeyState(updated);
  return updated;
}

export async function kmsGetActiveKey(tenantId: string, keyType: KeyType): Promise<KeyVersion | null> {
  const keys = await kmsListKeys(tenantId);
  return keys.find((k) => k.state === "active" && k.key_type === keyType) ?? null;
}

export { kmsKeyIsExpired } from "@/lib/kms/rotation";

export async function kmsListKeysDueForRotation(tenantId: string): Promise<KeyVersion[]> {
  const policy = await policyGet(tenantId);
  const interval = policy?.rotation_interval_days ?? null;
  const keys = await kmsListKeys(tenantId);
  return keys.filter((k) => keyIsDueForRotation(k, interval));
}

export function kmsRedactedView(kv: KeyVersion): Omit<KeyVersion, "encrypted_private_key"> & { encrypted_private_key: "[REDACTED]" } {
  return { ...kv, encrypted_private_key: "[REDACTED]" };
}
