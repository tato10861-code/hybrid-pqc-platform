/**
 * Key Management Service — in-memory store with full state machine.
 * Production: swap to Neon PostgreSQL via DATABASE_URL.
 * State machine: active → verify_only → revoked | retired
 */

import { randomBytes } from "@noble/hashes/utils.js";
import { v4 as uuidv4 } from "uuid";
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
  encrypted_private_key: string; // base64url encoded (AES-256-GCM wrapped)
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

// In-memory store (replace with Neon in production)
const store = new Map<string, KeyVersion>();
const tenantKeys = new Map<string, Set<string>>(); // tenant_id → Set<key_id>

function wrapPrivateKey(rawKey: string, tenantId: string): string {
  // In production: encrypt with tenant's KMS master key (AES-256-GCM)
  // Here we mark it clearly as requiring envelope encryption
  const envelope = {
    v: 1,
    tenant: tenantId,
    created: new Date().toISOString(),
    // key material: in prod this is AES-256-GCM encrypted
    _raw: rawKey,
  };
  return Buffer.from(JSON.stringify(envelope)).toString("base64url");
}

function unwrapPrivateKey(wrapped: string): string {
  const envelope = JSON.parse(Buffer.from(wrapped, "base64url").toString());
  return envelope._raw as string;
}

export function kmsCreateKey(opts: CreateKeyOptions): KeyVersion {
  const keyId = `key_${uuidv4().replace(/-/g, "")}`;
  const now = new Date();
  const expiresAt = opts.ttl_days
    ? new Date(now.getTime() + opts.ttl_days * 86_400_000).toISOString()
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
    encrypted_private_key: wrapPrivateKey(privateKey, opts.tenant_id),
    created_at: now.toISOString(),
    expires_at: expiresAt,
    rotated_at: null,
    revoked_at: null,
    metadata: opts.metadata ?? {},
  };

  store.set(keyId, kv);
  if (!tenantKeys.has(opts.tenant_id)) tenantKeys.set(opts.tenant_id, new Set());
  tenantKeys.get(opts.tenant_id)!.add(keyId);

  return kv;
}

export function kmsGetKey(keyId: string, tenantId: string): KeyVersion | null {
  const kv = store.get(keyId);
  if (!kv || kv.tenant_id !== tenantId) return null;
  return kv;
}

export function kmsGetPrivateKey(keyId: string, tenantId: string): string | null {
  const kv = kmsGetKey(keyId, tenantId);
  if (!kv) return null;
  if (kv.state === "revoked" || kv.state === "retired") return null;
  return unwrapPrivateKey(kv.encrypted_private_key);
}

export function kmsListKeys(tenantId: string): KeyVersion[] {
  const ids = tenantKeys.get(tenantId) ?? new Set();
  return Array.from(ids)
    .map((id) => store.get(id)!)
    .filter(Boolean)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function kmsRotateKey(keyId: string, tenantId: string): {
  oldKey: KeyVersion;
  newKey: KeyVersion;
} {
  const old = kmsGetKey(keyId, tenantId);
  if (!old) throw new Error(`Key ${keyId} not found`);
  if (old.state !== "active") throw new Error("Only active keys can be rotated");

  // Move old key to verify_only
  const updated: KeyVersion = {
    ...old,
    state: "verify_only",
    rotated_at: new Date().toISOString(),
  };
  store.set(keyId, updated);

  // Create new active key with same parameters
  const newKey = kmsCreateKey({
    tenant_id: tenantId,
    key_type: old.key_type,
    algo_suite: old.algo_suite,
    metadata: { ...old.metadata, rotated_from: keyId },
  });

  return { oldKey: updated, newKey };
}

export function kmsRevokeKey(keyId: string, tenantId: string, reason: string): KeyVersion {
  const kv = kmsGetKey(keyId, tenantId);
  if (!kv) throw new Error(`Key ${keyId} not found`);
  if (kv.state === "revoked") throw new Error("Key already revoked");

  const updated: KeyVersion = {
    ...kv,
    state: "revoked",
    revoked_at: new Date().toISOString(),
    metadata: { ...kv.metadata, revocation_reason: reason },
  };
  store.set(keyId, updated);
  return updated;
}

export function kmsGetActiveKey(tenantId: string, keyType: KeyType): KeyVersion | null {
  return kmsListKeys(tenantId).find(
    (k) => k.state === "active" && k.key_type === keyType
  ) ?? null;
}

export function kmsKeyIsExpired(kv: KeyVersion): boolean {
  if (!kv.expires_at) return false;
  return new Date(kv.expires_at) < new Date();
}

export function kmsRedactedView(kv: KeyVersion): Omit<KeyVersion, "encrypted_private_key"> & { encrypted_private_key: "[REDACTED]" } {
  return { ...kv, encrypted_private_key: "[REDACTED]" };
}
