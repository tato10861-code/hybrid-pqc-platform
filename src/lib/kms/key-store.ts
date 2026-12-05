/** Authenticated envelope-encrypted in-memory KMS. Production should use AWS KMS, Vault, or an HSM. */
import { createCipheriv, createDecipheriv, randomBytes as nodeRandomBytes } from "node:crypto";
import { v4 as uuidv4 } from "uuid";
import { hybridKemGenerateKeyPair, hybridSigGenerateKeyPair, serializePublicKey, serializePrivateKey, serializeSigPublicKey, serializeSigPrivateKey, type AlgoSuiteId } from "@/lib/crypto";

export type KeyState = "active" | "verify_only" | "revoked" | "retired";
export type KeyType = "kem" | "sig";
export type KeyVersion = { key_id: string; tenant_id: string; key_type: KeyType; algo_suite: AlgoSuiteId; state: KeyState; public_key: string; encrypted_private_key: string; created_at: string; expires_at: string | null; rotated_at: string | null; revoked_at: string | null; metadata: Record<string, string> };
export type CreateKeyOptions = { tenant_id: string; key_type: KeyType; algo_suite: AlgoSuiteId; ttl_days?: number; metadata?: Record<string, string> };

const store = new Map<string, KeyVersion>();
const tenantKeys = new Map<string, Set<string>>();
const AAD_VERSION = "pqc-envelope-v2";

function masterKey(): Buffer {
  const configured = process.env.PQC_MASTER_KEK_HEX;
  if (configured) {
    const key = Buffer.from(configured, "hex");
    if (key.length !== 32) throw new Error("PQC_MASTER_KEK_HEX must decode to exactly 32 bytes");
    return key;
  }
  if (process.env.NODE_ENV === "production") throw new Error("PQC_MASTER_KEK_HEX is required in production");
  const g = globalThis as typeof globalThis & { __pqcDemoKek?: Buffer };
  g.__pqcDemoKek ??= nodeRandomBytes(32);
  return g.__pqcDemoKek;
}

function wrap(raw: string, tenantId: string, keyId: string): string {
  const nonce = nodeRandomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), nonce);
  cipher.setAAD(Buffer.from(`${AAD_VERSION}:${tenantId}:${keyId}`));
  const ciphertext = Buffer.concat([cipher.update(Buffer.from(raw)), cipher.final()]);
  return Buffer.concat([Buffer.from([2]), nonce, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

function unwrap(encoded: string, tenantId: string, keyId: string): string {
  const raw = Buffer.from(encoded, "base64url");
  if (raw.length < 29 || raw[0] !== 2) throw new Error("Unsupported key envelope");
  const decipher = createDecipheriv("aes-256-gcm", masterKey(), raw.subarray(1, 13));
  decipher.setAAD(Buffer.from(`${AAD_VERSION}:${tenantId}:${keyId}`));
  decipher.setAuthTag(raw.subarray(13, 29));
  return Buffer.concat([decipher.update(raw.subarray(29)), decipher.final()]).toString("utf8");
}

export function kmsCreateKey(opts: CreateKeyOptions): KeyVersion {
  const keyId = `key_${uuidv4().replace(/-/g, "")}`;
  const now = new Date();
  const expiresAt = opts.ttl_days ? new Date(now.getTime() + opts.ttl_days * 86400000).toISOString() : null;
  let publicKey: string; let privateKey: string;
  if (opts.algo_suite === "hybrid-kem-x25519-mlkem768") { const kp = hybridKemGenerateKeyPair(); publicKey = serializePublicKey(kp.publicKey); privateKey = serializePrivateKey(kp.secretKey); }
  else { const kp = hybridSigGenerateKeyPair(); publicKey = serializeSigPublicKey(kp.publicKey); privateKey = serializeSigPrivateKey(kp.secretKey); }
  const kv: KeyVersion = { key_id: keyId, tenant_id: opts.tenant_id, key_type: opts.key_type, algo_suite: opts.algo_suite, state: "active", public_key: publicKey, encrypted_private_key: wrap(privateKey, opts.tenant_id, keyId), created_at: now.toISOString(), expires_at: expiresAt, rotated_at: null, revoked_at: null, metadata: opts.metadata ?? {} };
  store.set(keyId, kv); if (!tenantKeys.has(opts.tenant_id)) tenantKeys.set(opts.tenant_id, new Set()); tenantKeys.get(opts.tenant_id)!.add(keyId); return kv;
}

export function kmsGetKey(keyId: string, tenantId: string): KeyVersion | null { const kv = store.get(keyId); return kv && kv.tenant_id === tenantId ? kv : null; }
export function kmsKeyIsExpired(kv: KeyVersion): boolean { return Boolean(kv.expires_at && Date.parse(kv.expires_at) <= Date.now()); }
export function kmsGetPrivateKey(keyId: string, tenantId: string): string | null { const kv = kmsGetKey(keyId, tenantId); if (!kv || kv.state === "revoked" || kv.state === "retired" || kmsKeyIsExpired(kv)) return null; return unwrap(kv.encrypted_private_key, tenantId, keyId); }
export function kmsListKeys(tenantId: string): KeyVersion[] { const ids = tenantKeys.get(tenantId) ?? new Set(); return Array.from(ids).map((id) => store.get(id)!).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at)); }
export function kmsRotateKey(keyId: string, tenantId: string): { oldKey: KeyVersion; newKey: KeyVersion } { const old = kmsGetKey(keyId, tenantId); if (!old) throw new Error(`Key ${keyId} not found`); if (old.state !== "active") throw new Error("Only active keys can be rotated"); const oldKey = { ...old, state: "verify_only" as const, rotated_at: new Date().toISOString() }; store.set(keyId, oldKey); const newKey = kmsCreateKey({ tenant_id: tenantId, key_type: old.key_type, algo_suite: old.algo_suite, metadata: { ...old.metadata, rotated_from: keyId } }); return { oldKey, newKey }; }
export function kmsRevokeKey(keyId: string, tenantId: string, reason: string): KeyVersion { const kv = kmsGetKey(keyId, tenantId); if (!kv) throw new Error(`Key ${keyId} not found`); if (kv.state === "revoked") throw new Error("Key already revoked"); const updated = { ...kv, state: "revoked" as const, revoked_at: new Date().toISOString(), metadata: { ...kv.metadata, revocation_reason: reason } }; store.set(keyId, updated); return updated; }
export function kmsGetActiveKey(tenantId: string, keyType: KeyType): KeyVersion | null { return kmsListKeys(tenantId).find((k) => k.state === "active" && k.key_type === keyType) ?? null; }
export function kmsRedactedView(kv: KeyVersion): Omit<KeyVersion, "encrypted_private_key"> & { encrypted_private_key: "[REDACTED]" } { return { ...kv, encrypted_private_key: "[REDACTED]" }; }
