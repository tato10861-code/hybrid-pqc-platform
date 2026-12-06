import { test } from "node:test";
import assert from "node:assert/strict";
import { sealSecret, openSecret, resolveMasterKek } from "../../src/lib/kms/envelope.ts";

const kek = Buffer.alloc(32, 7);
const secret = "ML-KEM-768-secret-key-material";
const aad = "tenant_a:key_1";

test("round-trips the secret with matching AAD", () => {
  assert.equal(openSecret(sealSecret(secret, aad, kek), aad, kek), secret);
});

test("sealed output does not contain the plaintext", () => {
  const sealed = sealSecret(secret, aad, kek);
  assert.ok(!sealed.includes(secret));
  assert.ok(!Buffer.from(sealed, "base64url").includes(Buffer.from(secret)));
});

test("uses a fresh nonce per seal", () => {
  assert.notEqual(sealSecret(secret, aad, kek), sealSecret(secret, aad, kek));
});

test("rejects a different tenant or key id (AAD binding)", () => {
  const sealed = sealSecret(secret, aad, kek);
  assert.throws(() => openSecret(sealed, "tenant_b:key_1", kek));
  assert.throws(() => openSecret(sealed, "tenant_a:key_2", kek));
});

test("rejects tampered ciphertext", () => {
  const raw = Buffer.from(sealSecret(secret, aad, kek), "base64url");
  raw[raw.length - 1] ^= 0x01;
  assert.throws(() => openSecret(raw.toString("base64url"), aad, kek));
});

test("rejects the wrong KEK", () => {
  const sealed = sealSecret(secret, aad, kek);
  assert.throws(() => openSecret(sealed, aad, Buffer.alloc(32, 9)));
});

test("rejects malformed input", () => {
  assert.throws(() => openSecret("AAAA", aad, kek), /Malformed/);
});

test("KEK resolution: valid hex, invalid hex, and production fail-closed", () => {
  assert.equal(resolveMasterKek({ PQC_MASTER_KEK_HEX: "aa".repeat(32) }).length, 32);
  assert.throws(() => resolveMasterKek({ PQC_MASTER_KEK_HEX: "zz" }), /64 hex/);
  assert.throws(() => resolveMasterKek({ NODE_ENV: "production" }), /required in production/);
});

test("refuses the public CI test KEK in production", () => {
  const publicKek = "aa0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";
  assert.throws(() => resolveMasterKek({ NODE_ENV: "production", PQC_MASTER_KEK_HEX: publicKek }), /public CI test key/);
  assert.equal(resolveMasterKek({ NODE_ENV: "development", PQC_MASTER_KEK_HEX: publicKek }).length, 32);
});

