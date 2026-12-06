import { test } from "node:test";
import assert from "node:assert/strict";
import {
  kmsKeyIsExpired,
  keyIsDueForRotation,
} from "../../src/lib/kms/rotation.ts";
import {
  auditExport,
  auditLog,
  auditVerifyChain,
} from "../../src/lib/audit/index.ts";

function makeKey(overrides: Record<string, unknown> = {}) {
  const now = new Date();
  return {
    key_id: "key_test1",
    tenant_id: "tenant_t",
    key_type: "kem" as const,
    algo_suite: "hybrid-kem-x25519-mlkem768" as const,
    state: "active" as const,
    public_key: "pk",
    encrypted_private_key: "sealed",
    created_at: new Date(now.getTime() - 10 * 86_400_000).toISOString(),
    expires_at: null,
    rotated_at: null,
    revoked_at: null,
    metadata: {},
    ...overrides,
  };
}

test("expired keys are flagged; keys without expiry never expire", () => {
  const expired = makeKey({
    expires_at: new Date(Date.now() - 1000).toISOString(),
  });
  const fresh = makeKey({
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  });
  const noTtl = makeKey();

  assert.equal(kmsKeyIsExpired(expired), true);
  assert.equal(kmsKeyIsExpired(fresh), false);
  assert.equal(kmsKeyIsExpired(noTtl), false);
});

test("age-based rotation is due only beyond the policy interval", () => {
  const tenDaysOld = makeKey();

  assert.equal(keyIsDueForRotation(tenDaysOld, 30), false);
  assert.equal(keyIsDueForRotation(tenDaysOld, 7), true);
  assert.equal(keyIsDueForRotation(tenDaysOld, null), false);

  const exactlyAtInterval = makeKey({
    created_at: new Date(Date.now() - 7 * 86_400_000).toISOString(),
  });
  assert.equal(keyIsDueForRotation(exactlyAtInterval, 7), false);

  const revokedOld = makeKey({ state: "revoked" });
  assert.equal(keyIsDueForRotation(revokedOld, 1), false);
});

test("expiry forces rotation regardless of the policy interval", () => {
  const expired = makeKey({
    expires_at: new Date(Date.now() - 1000).toISOString(),
  });
  assert.equal(keyIsDueForRotation(expired, 3650), true);
  assert.equal(keyIsDueForRotation(expired, null), true);
});

test("audit export returns tenant events ascending and preserves the chain", async () => {
  for (let i = 0; i < 3; i++) {
    await auditLog({
      tenant_id: "tenant_export",
      action: "key.create",
      resource_id: `key_${i}`,
      outcome: "success",
      details: { seq: i },
    });
  }
  await auditLog({
    tenant_id: "tenant_other",
    action: "key.create",
    resource_id: "key_foreign",
    outcome: "success",
    details: {},
  });

  const events = await auditExport("tenant_export");
  assert.ok(events.length >= 3);
  assert.ok(events.every((e) => e.tenant_id === "tenant_export"));
  for (let i = 1; i < events.length; i++) {
    assert.ok(
      events[i - 1].timestamp.localeCompare(events[i].timestamp) <= 0,
      "export must be in ascending timestamp order"
    );
  }

  const chain = await auditVerifyChain();
  assert.equal(chain.valid, true);
});
