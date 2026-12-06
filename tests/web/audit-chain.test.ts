import { test } from "node:test";
import assert from "node:assert/strict";
import { auditLog, auditVerifyChain, type AuditAction } from "../../src/lib/audit/index.ts";

test("audit events form a verifiable SHA-256 hash chain", async () => {
  const actions: AuditAction[] = ["key.create", "crypto.sign", "auth.failure"];
  for (const action of actions) {
    await auditLog({
      tenant_id: "tenant_chain",
      action,
      resource_id: "key_test",
      outcome: "success",
      details: { i: 1 },
    });
  }

  const result = await auditVerifyChain();
  assert.equal(result.valid, true);
  assert.equal(result.broken_at, null);
  assert.ok(result.checked >= actions.length);
});

test("each event links to its predecessor via prev_hash", async () => {
  const first = await auditLog({
    tenant_id: "tenant_chain2",
    action: "key.rotate",
    resource_id: null,
    outcome: "success",
    details: {},
  });
  const second = await auditLog({
    tenant_id: "tenant_chain2",
    action: "crypto.verify",
    resource_id: null,
    outcome: "failure",
    details: {},
  });

  assert.ok(first.event_hash);
  assert.equal(second.prev_hash, first.event_hash);
  assert.notEqual(second.event_hash, second.prev_hash);
});
