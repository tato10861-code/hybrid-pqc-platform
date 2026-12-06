import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hybridKemGenerateKeyPair,
  serializePublicKey,
  deserializePublicKey,
  serializePrivateKey,
  deserializePrivateKey,
  KEM_PUBLIC_KEY_BYTES,
  KEM_PRIVATE_KEY_BYTES,
} from "../../src/lib/crypto/hybrid-kem.ts";
import {
  hybridSigGenerateKeyPair,
  serializeSigPublicKey,
  deserializeSigPublicKey,
  serializeSigPrivateKey,
  deserializeSigPrivateKey,
  serializeSignature,
  deserializeSignature,
} from "../../src/lib/crypto/hybrid-sig.ts";

test("KEM public key deserialization enforces exact length", () => {
  const kp = hybridKemGenerateKeyPair();
  const ok = deserializePublicKey(serializePublicKey(kp.publicKey));
  assert.equal(ok.x25519.length, 32);
  assert.equal(ok.mlKem.length, 1184);

  assert.throws(() => deserializePublicKey("AAAA"), /expected \d+ bytes/);
  const truncated = serializePublicKey(kp.publicKey).slice(0, 40);
  assert.throws(() => deserializePublicKey(truncated), /Malformed hybrid KEM public key/);
  assert.throws(
    () => deserializePublicKey(Buffer.alloc(KEM_PUBLIC_KEY_BYTES + 1).toString("base64url")),
    /Malformed hybrid KEM public key/,
  );
});

test("KEM private key deserialization enforces exact length", () => {
  const kp = hybridKemGenerateKeyPair();
  deserializePrivateKey(serializePrivateKey(kp.secretKey));
  assert.throws(() => deserializePrivateKey("AAAA"), /Malformed hybrid KEM private key/);
  assert.throws(
    () => deserializePrivateKey(Buffer.alloc(KEM_PRIVATE_KEY_BYTES - 1).toString("base64url")),
    /Malformed hybrid KEM private key/,
  );
});

test("signing key deserialization enforces exact length", () => {
  const kp = hybridSigGenerateKeyPair();
  deserializeSigPublicKey(serializeSigPublicKey(kp.publicKey));
  deserializeSigPrivateKey(serializeSigPrivateKey(kp.secretKey));
  assert.throws(() => deserializeSigPublicKey("AAAA"), /Malformed hybrid signing public key/);
  assert.throws(() => deserializeSigPrivateKey("AAAA"), /Malformed hybrid signing private key/);
});

test("composite signature deserialization rejects out-of-bounds lengths", () => {
  const kp = hybridSigGenerateKeyPair();
  const message = new TextEncoder().encode("bounds check");
  const sig = serializeSignature({
    ed25519Sig: new Uint8Array(64),
    mlDsaSig: new Uint8Array(10),
  });
  void kp;
  void message;
  deserializeSignature(sig);

  assert.throws(() => deserializeSignature("AAAA"), /truncated header/);

  const forged = Buffer.alloc(6);
  forged.writeUInt16BE(64, 2);
  forged.writeUInt16BE(10, 4);
  assert.throws(
    () => deserializeSignature(forged.toString("base64url")),
    /out of bounds/,
  );
});
