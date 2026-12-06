import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomBytes } from "node:crypto";
import { setDatabaseForTests, type Handle } from "../../src/lib/db.ts";
import { kmsCreateKey, kmsGetKey, kmsGetPrivateKey, kmsListKeys, kmsRotateKey, kmsRevokeKey } from "../../src/lib/kms/key-store.ts";
import { tenantCreate, tenantFromApiKey, tenantCheckRateLimit } from "../../src/lib/tenancy/index.ts";
import { policyGet, policyUpsert } from "../../src/lib/policy/index.ts";
import { auditLog, auditQuery, auditStats } from "../../src/lib/audit/index.ts";
import {
  hybridKemEncapsulate,
  hybridKemDecapsulate,
  deserializePublicKey,
  deserializePrivateKey,
} from "../../src/lib/crypto/hybrid-kem.ts";
import {
  hybridSign,
  hybridVerify,
  deserializeSigPrivateKey,
  deserializeSigPublicKey,
} from "../../src/lib/crypto/hybrid-sig.ts";

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : "TEST_DATABASE_URL not set";
// Each run gets its own schema, dropped afterwards, so no existing tables are ever touched.
const schema = `pqc_test_${randomBytes(6).toString("hex")}`;
const pool = url ? new pg.Pool({ connectionString: url, max: 4 }) : null;
pool?.on("connect", (client) => {
  client.query(`SET search_path TO ${schema}`);
});

const handle: Handle = async (strings, ...values) => {
  let text = "";
  strings.forEach((part, i) => {
    text += part;
    if (i < values.length) text += `$${i + 1}`;
  });
  const result = await pool!.query(text, values as unknown[]);
  return result.rows;
};

before(async () => {
  if (!pool) return;
  await pool.query(`CREATE SCHEMA ${schema}`);
  setDatabaseForTests(handle);
});

after(async () => {
  setDatabaseForTests(null);
  await pool?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await pool?.end();
});

test("tenant keys are stored hashed and resolve to their tenant", { skip }, async () => {
  const { tenant, apiKey } = await tenantCreate("Acme");
  const resolved = await tenantFromApiKey(apiKey);
  assert.equal(resolved?.tenant_id, tenant.tenant_id);
  assert.equal(resolved?.read_only, false);
  assert.equal(await tenantFromApiKey("pqc_live_not_a_real_key"), null);

  const rows = await pool!.query(`SELECT api_key_hash FROM ${schema}.pqc_tenants WHERE tenant_id = $1`, [tenant.tenant_id]);
  const stored = String(rows.rows[0].api_key_hash);
  assert.notEqual(stored, apiKey);
  assert.ok(!stored.includes(apiKey));
  assert.match(stored, /^[0-9a-f]{64}$/);
});

const demoKey = process.env.PQC_DEMO_API_KEY ?? "";

test("demo key from PQC_DEMO_API_KEY is read-only", { skip: !demoKey }, async () => {
  const demo = await tenantFromApiKey(demoKey);
  assert.equal(demo?.tenant_id, "tenant_demo");
  assert.equal(demo?.read_only, true);
});

test("KEM key is sealed at rest and decrypts to a working private key", { skip }, async () => {
  const { tenant } = await tenantCreate("KEM Org");
  const kv = await kmsCreateKey({ tenant_id: tenant.tenant_id, key_type: "kem", algo_suite: "hybrid-kem-x25519-mlkem768" });

  const stored = (await pool!.query(`SELECT encrypted_private_key FROM ${schema}.pqc_keys WHERE key_id = $1`, [kv.key_id])).rows[0].encrypted_private_key as string;
  const plainPrivate = await kmsGetPrivateKey(kv.key_id, tenant.tenant_id);
  assert.ok(plainPrivate);
  assert.ok(!stored.includes(plainPrivate!), "plaintext private key must not appear in the database");

  const pub = deserializePublicKey(kv.public_key);
  const { sharedSecret, ciphertext } = hybridKemEncapsulate(pub);
  const recovered = hybridKemDecapsulate(deserializePrivateKey(plainPrivate!), pub, ciphertext);
  assert.deepEqual(Buffer.from(recovered), Buffer.from(sharedSecret));
});

test("stored signing key signs and verifies end to end", { skip }, async () => {
  const { tenant } = await tenantCreate("Sig Org");
  const kv = await kmsCreateKey({ tenant_id: tenant.tenant_id, key_type: "sig", algo_suite: "hybrid-sig-ed25519-mldsa65" });
  const sk = deserializeSigPrivateKey((await kmsGetPrivateKey(kv.key_id, tenant.tenant_id))!);
  const pk = deserializeSigPublicKey(kv.public_key);
  const message = new TextEncoder().encode("release-artifact-v1");
  const sig = hybridSign(message, sk);
  assert.equal(hybridVerify(message, sig, pk), true);
  assert.equal(hybridVerify(new TextEncoder().encode("release-artifact-v2"), sig, pk), false);
});

test("rotation demotes the old key and issues an active replacement", { skip }, async () => {
  const { tenant } = await tenantCreate("Rotate Org");
  const original = await kmsCreateKey({ tenant_id: tenant.tenant_id, key_type: "kem", algo_suite: "hybrid-kem-x25519-mlkem768" });
  const { oldKey, newKey } = await kmsRotateKey(original.key_id, tenant.tenant_id);

  assert.equal((await kmsGetKey(original.key_id, tenant.tenant_id))?.state, "verify_only");
  assert.equal(oldKey.state, "verify_only");
  assert.equal(newKey.state, "active");
  assert.equal(newKey.metadata.rotated_from, original.key_id);
  assert.notEqual(await kmsGetPrivateKey(original.key_id, tenant.tenant_id), null);
});

test("revocation blocks private key access and cannot repeat", { skip }, async () => {
  const { tenant } = await tenantCreate("Revoke Org");
  const kv = await kmsCreateKey({ tenant_id: tenant.tenant_id, key_type: "kem", algo_suite: "hybrid-kem-x25519-mlkem768" });
  const revoked = await kmsRevokeKey(kv.key_id, tenant.tenant_id, "compromise drill");
  assert.equal(revoked.state, "revoked");
  assert.equal(await kmsGetPrivateKey(kv.key_id, tenant.tenant_id), null);
  await assert.rejects(() => kmsRevokeKey(kv.key_id, tenant.tenant_id, "again"), /already revoked/);
});

test("tenants cannot read each other's keys", { skip }, async () => {
  const a = (await tenantCreate("Tenant A")).tenant;
  const b = (await tenantCreate("Tenant B")).tenant;
  const kv = await kmsCreateKey({ tenant_id: a.tenant_id, key_type: "kem", algo_suite: "hybrid-kem-x25519-mlkem768" });
  assert.equal(await kmsGetKey(kv.key_id, b.tenant_id), null);
  assert.equal(await kmsGetPrivateKey(kv.key_id, b.tenant_id), null);
  assert.equal((await kmsListKeys(b.tenant_id)).length, 0);
  assert.equal((await kmsListKeys(a.tenant_id)).length, 1);
});

test("policy upsert keeps its id and defaults to no classical fallback", { skip }, async () => {
  const { tenant } = await tenantCreate("Policy Org");
  assert.equal(await policyGet(tenant.tenant_id), null);
  const first = await policyUpsert(tenant.tenant_id, {
    kem_suite: "X25519+ML-KEM-768", sig_suite: "Ed25519+ML-DSA-65",
    allow_classical_fallback: false, rotation_interval_days: 90,
  });
  assert.equal(first.created, true);
  const second = await policyUpsert(tenant.tenant_id, {
    kem_suite: "X25519+ML-KEM-768", sig_suite: "Ed25519+ML-DSA-65",
    allow_classical_fallback: false, rotation_interval_days: 30,
  });
  assert.equal(second.created, false);
  assert.equal(second.policy.policy_id, first.policy.policy_id);
  const read = await policyGet(tenant.tenant_id);
  assert.equal(read?.rotation_interval_days, 30);
  assert.equal(read?.allow_classical_fallback, false);
});

test("audit trail filters by tenant and action and never stores raw keys", { skip }, async () => {
  const { tenant, apiKey } = await tenantCreate("Audit Org");
  await auditLog({ tenant_id: tenant.tenant_id, api_key: apiKey, action: "key.create", resource_id: "k1", outcome: "success", source_ip: null, user_agent: null, details: {} });
  await auditLog({ tenant_id: tenant.tenant_id, api_key: apiKey, action: "crypto.sign", resource_id: "k1", outcome: "failure", source_ip: null, user_agent: null, details: {} });

  const all = await auditQuery({ tenant_id: tenant.tenant_id });
  assert.equal(all.total, 2);
  const onlyCreate = await auditQuery({ tenant_id: tenant.tenant_id, action: "key.create" });
  assert.equal(onlyCreate.total, 1);
  for (const item of all.items) {
    assert.match(String(item.actor_id), /^sha256:[0-9a-f]{16}$/);
    assert.ok(!JSON.stringify(item).includes(apiKey));
  }
  const stats = await auditStats(tenant.tenant_id);
  assert.equal(stats.total, 2);
  assert.equal(stats.by_action["crypto.sign"], 1);
  assert.equal(stats.failures_24h, 1);
});

test("rate limit allows up to the tenant budget per minute, then blocks", { skip }, async () => {
  const { tenant } = await tenantCreate("Rate Org");
  assert.equal(await tenantCheckRateLimit(tenant.tenant_id, 2), true);
  assert.equal(await tenantCheckRateLimit(tenant.tenant_id, 2), true);
  assert.equal(await tenantCheckRateLimit(tenant.tenant_id, 2), false);
});

test("rate limit window resets in the next minute", { skip }, async () => {
  const { tenant } = await tenantCreate("Window Org");
  await tenantCheckRateLimit(tenant.tenant_id, 1);
  assert.equal(await tenantCheckRateLimit(tenant.tenant_id, 1), false);
  await pool!.query(`UPDATE ${schema}.pqc_rate_limits SET window_start = '2000-01-01T00:00:00Z' WHERE tenant_id = $1`, [tenant.tenant_id]);
  assert.equal(await tenantCheckRateLimit(tenant.tenant_id, 1), true);
});

