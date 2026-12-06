import { test } from "node:test";
import assert from "node:assert/strict";
import { CreateKeySchema } from "../../src/lib/kms/key-request.ts";

const kemRequest = {
  key_type: "kem" as const,
  algo_suite: "hybrid-kem-x25519-mlkem768" as const,
};

test("key request schema accepts a valid KEM request", () => {
  const parsed = CreateKeySchema.safeParse({ ...kemRequest, ttl_days: 90 });
  assert.equal(parsed.success, true);
});

test("key request schema rejects a mismatched key type and suite", () => {
  const parsed = CreateKeySchema.safeParse({
    key_type: "sig",
    algo_suite: "hybrid-kem-x25519-mlkem768",
  });
  assert.equal(parsed.success, false);
  if (!parsed.success) assert.match(parsed.error.issues[0].message, /key_type must be kem/);
});

test("key request schema bounds metadata and TTL", () => {
  const metadata = Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`k${i}`, "v"]));
  assert.equal(CreateKeySchema.safeParse({ ...kemRequest, metadata }).success, false);
  assert.equal(CreateKeySchema.safeParse({ ...kemRequest, ttl_days: 0 }).success, false);
  assert.equal(CreateKeySchema.safeParse({ ...kemRequest, ttl_days: 3651 }).success, false);
});
