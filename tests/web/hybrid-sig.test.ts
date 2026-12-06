import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hybridSigGenerateKeyPair,
  hybridSign,
  hybridVerify,
  serializeSigPrivateKey,
  deserializeSigPrivateKey,
  serializeSigPublicKey,
  deserializeSigPublicKey,
  serializeSignature,
  deserializeSignature,
} from "../../src/lib/crypto/hybrid-sig.ts";

const message = new TextEncoder().encode("hybrid signature test");

test("composite signature verifies with the matching public key", () => {
  const kp = hybridSigGenerateKeyPair();
  const sig = hybridSign(message, kp.secretKey);
  assert.equal(hybridVerify(message, sig, kp.publicKey), true);
});

test("survives serialization round trip of keys and signature", () => {
  const kp = hybridSigGenerateKeyPair();
  const sk = deserializeSigPrivateKey(serializeSigPrivateKey(kp.secretKey));
  const pk = deserializeSigPublicKey(serializeSigPublicKey(kp.publicKey));
  const sig = deserializeSignature(serializeSignature(hybridSign(message, sk)));
  assert.equal(hybridVerify(message, sig, pk), true);
});

test("rejects a modified message", () => {
  const kp = hybridSigGenerateKeyPair();
  const sig = hybridSign(message, kp.secretKey);
  const other = new TextEncoder().encode("hybrid signature tampered");
  assert.equal(hybridVerify(other, sig, kp.publicKey), false);
});

test("rejects verification under a different key", () => {
  const signer = hybridSigGenerateKeyPair();
  const stranger = hybridSigGenerateKeyPair();
  const sig = hybridSign(message, signer.secretKey);
  assert.equal(hybridVerify(message, sig, stranger.publicKey), false);
});

test("requires both components: a broken ML-DSA part fails verification", () => {
  const kp = hybridSigGenerateKeyPair();
  const sig = hybridSign(message, kp.secretKey);
  sig.mlDsaSig[0] ^= 0x01;
  assert.equal(hybridVerify(message, sig, kp.publicKey), false);
});
