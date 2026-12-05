/** Envelope-encrypted KMS with durable Neon persistence when DATABASE_URL is configured. */
import { createCipheriv, createDecipheriv, randomBytes as nodeRandomBytes } from "node:crypto";
import { v4 as uuidv4 } from "uuid";
import { dbReady } from "@/lib/db";
import { hybridKemGenerateKeyPair, hybridSigGenerateKeyPair, serializePublicKey, serializePrivateKey, serializeSigPublicKey, serializeSigPrivateKey, type AlgoSuiteId } from "@/lib/crypto";

export type KeyState = "active" | "verify_only" | "revoked" | "retired";
export type KeyType = "kem" | "sig";
export type KeyVersion = { key_id: string; tenant_id: string; key_type: KeyType; algo_suite: AlgoSuiteId; state: KeyState; public_key: string; encrypted_private_key: string; created_at: string; expires_at: string | null; rotated_at: string | null; revoked_at: string | null; metadata: Record<string, string> };
export type CreateKeyOptions = { tenant_id: string; key_type: KeyType; algo_suite: AlgoSuiteId; ttl_days?: number; metadata?: Record<string, string> };

const store = new Map<string, KeyVersion>();
const AAD_VERSION = "pqc-envelope-v2";

function masterKey(): Buffer {
  const configured = process.env.PQC_MASTER_KEK_HEX;
  if (configured) { const key = Buffer.from(configured, "hex"); if (key.length !== 32) throw new Error("PQC_MASTER_KEK_HEX must decode to exactly 32 bytes"); return key; }
  if (process.env.NODE_ENV === "production") throw new Error("PQC_MASTER_KEK_HEX is required in production");
  const g = globalThis as typeof globalThis & { __pqcDemoKek?: Buffer }; g.__pqcDemoKek ??= nodeRandomBytes(32); return g.__pqcDemoKek;
}
function wrap(raw: string, tenantId: string, keyId: string): string { const nonce = nodeRandomBytes(12); const cipher = createCipheriv("aes-256-gcm", masterKey(), nonce); cipher.setAAD(Buffer.from(`${AAD_VERSION}:${tenantId}:${keyId}`)); const ciphertext = Buffer.concat([cipher.update(Buffer.from(raw)), cipher.final()]); return Buffer.concat([Buffer.from([2]), nonce, cipher.getAuthTag(), ciphertext]).toString("base64url"); }
function unwrap(encoded: string, tenantId: string, keyId: string): string { const raw = Buffer.from(encoded, "base64url"); if (raw.length < 29 || raw[0] !== 2) throw new Error("Unsupported key envelope"); const decipher = createDecipheriv("aes-256-gcm", masterKey(), raw.subarray(1, 13)); decipher.setAAD(Buffer.from(`${AAD_VERSION}:${tenantId}:${keyId}`)); decipher.setAuthTag(raw.subarray(13, 29)); return Buffer.concat([decipher.update(raw.subarray(29)), decipher.final()]).toString("utf8"); }
function rowToKey(row: Record<string, unknown>): KeyVersion { return { key_id: String(row.key_id), tenant_id: String(row.tenant_id), key_type: row.key_type as KeyType, algo_suite: row.algo_suite as AlgoSuiteId, state: row.state as KeyState, public_key: String(row.public_key), encrypted_private_key: String(row.encrypted_private_key), created_at: new Date(String(row.created_at)).toISOString(), expires_at: row.expires_at ? new Date(String(row.expires_at)).toISOString() : null, rotated_at: row.rotated_at ? new Date(String(row.rotated_at)).toISOString() : null, revoked_at: row.revoked_at ? new Date(String(row.revoked_at)).toISOString() : null, metadata: (row.metadata ?? {}) as Record<string, string> }; }

export async function kmsCreateKey(opts: CreateKeyOptions): Promise<KeyVersion> {
  const keyId = `key_${uuidv4().replace(/-/g, "")}`; const now = new Date(); const expiresAt = opts.ttl_days ? new Date(now.getTime() + opts.ttl_days * 86400000).toISOString() : null;
  let publicKey: string; let privateKey: string;
  if (opts.algo_suite === "hybrid-kem-x25519-mlkem768") { const kp = hybridKemGenerateKeyPair(); publicKey = serializePublicKey(kp.publicKey); privateKey = serializePrivateKey(kp.secretKey); } else { const kp = hybridSigGenerateKeyPair(); publicKey = serializeSigPublicKey(kp.publicKey); privateKey = serializeSigPrivateKey(kp.secretKey); }
  const kv: KeyVersion = { key_id: keyId, tenant_id: opts.tenant_id, key_type: opts.key_type, algo_suite: opts.algo_suite, state: "active", public_key: publicKey, encrypted_private_key: wrap(privateKey, opts.tenant_id, keyId), created_at: now.toISOString(), expires_at: expiresAt, rotated_at: null, revoked_at: null, metadata: opts.metadata ?? {} };
  const sql = await dbReady();
  if (sql) await sql`INSERT INTO pqc_keys (key_id,tenant_id,key_type,algo_suite,state,public_key,encrypted_private_key,created_at,expires_at,metadata) VALUES (${kv.key_id},${kv.tenant_id},${kv.key_type},${kv.algo_suite},${kv.state},${kv.public_key},${kv.encrypted_private_key},${kv.created_at},${kv.expires_at},${JSON.stringify(kv.metadata)})`;
  else store.set(keyId, kv);
  return kv;
}
export async function kmsGetKey(keyId: string, tenantId: string): Promise<KeyVersion | null> { const sql = await dbReady(); if (sql) { const rows = await sql`SELECT * FROM pqc_keys WHERE key_id=${keyId} AND tenant_id=${tenantId} LIMIT 1`; return rows[0] ? rowToKey(rows[0] as Record<string, unknown>) : null; } const kv = store.get(keyId); return kv && kv.tenant_id === tenantId ? kv : null; }
export function kmsKeyIsExpired(kv: KeyVersion): boolean { return Boolean(kv.expires_at && Date.parse(kv.expires_at) <= Date.now()); }
export async function kmsGetPrivateKey(keyId: string, tenantId: string): Promise<string | null> { const kv = await kmsGetKey(keyId, tenantId); if (!kv || kv.state === "revoked" || kv.state === "retired" || kmsKeyIsExpired(kv)) return null; return unwrap(kv.encrypted_private_key, tenantId, keyId); }
export async function kmsListKeys(tenantId: string): Promise<KeyVersion[]> { const sql = await dbReady(); if (sql) { const rows = await sql`SELECT * FROM pqc_keys WHERE tenant_id=${tenantId} ORDER BY created_at DESC`; return rows.map((r) => rowToKey(r as Record<string, unknown>)); } return Array.from(store.values()).filter((k) => k.tenant_id === tenantId).sort((a, b) => b.created_at.localeCompare(a.created_at)); }
export async function kmsRotateKey(keyId: string, tenantId: string): Promise<{ oldKey: KeyVersion; newKey: KeyVersion }> { const old = await kmsGetKey(keyId, tenantId); if (!old) throw new Error(`Key ${keyId} not found`); if (old.state !== "active") throw new Error("Only active keys can be rotated"); const oldKey = { ...old, state: "verify_only" as const, rotated_at: new Date().toISOString() }; const sql = await dbReady(); if (sql) await sql`UPDATE pqc_keys SET state=${oldKey.state}, rotated_at=${oldKey.rotated_at} WHERE key_id=${keyId} AND tenant_id=${tenantId}`; else store.set(keyId, oldKey); const newKey = await kmsCreateKey({ tenant_id: tenantId, key_type: old.key_type, algo_suite: old.algo_suite, metadata: { ...old.metadata, rotated_from: keyId } }); return { oldKey, newKey }; }
export async function kmsRevokeKey(keyId: string, tenantId: string, reason: string): Promise<KeyVersion> { const kv = await kmsGetKey(keyId, tenantId); if (!kv) throw new Error(`Key ${keyId} not found`); if (kv.state === "revoked") throw new Error("Key already revoked"); const updated = { ...kv, state: "revoked" as const, revoked_at: new Date().toISOString(), metadata: { ...kv.metadata, revocation_reason: reason } }; const sql = await dbReady(); if (sql) await sql`UPDATE pqc_keys SET state=${updated.state}, revoked_at=${updated.revoked_at}, metadata=${JSON.stringify(updated.metadata)} WHERE key_id=${keyId} AND tenant_id=${tenantId}`; else store.set(keyId, updated); return updated; }
export function kmsRedactedView(kv: KeyVersion): Omit<KeyVersion, "encrypted_private_key"> & { encrypted_private_key: "[REDACTED]" } { return { ...kv, encrypted_private_key: "[REDACTED]" }; }
