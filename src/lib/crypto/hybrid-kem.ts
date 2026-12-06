/**
 * Hybrid Key Encapsulation: X25519 + ML-KEM-768
 * Combiner: KDF(ss_x25519 || ss_mlkem || ek_x25519 || ek_mlkem || "hybrid-kem-v1")
 * Per IETF draft-ounsworth-cfrg-kem-combiners
 */

import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { x25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { randomBytes } from "@noble/hashes/utils.js";

export type HybridKEMPublicKey = {
  x25519: Uint8Array;   // 32 bytes
  mlKem: Uint8Array;    // 1184 bytes (ML-KEM-768)
};

export type HybridKEMPrivateKey = {
  x25519: Uint8Array;   // 32 bytes
  mlKem: Uint8Array;    // 2400 bytes (ML-KEM-768)
};

export type HybridKEMKeyPair = {
  publicKey: HybridKEMPublicKey;
  secretKey: HybridKEMPrivateKey;
};

export type HybridCiphertext = {
  x25519EphemeralPub: Uint8Array;  // 32 bytes
  mlKemCt: Uint8Array;              // 1088 bytes
};

export const HYBRID_KEM_COMBINER_LABEL = "hybrid-kem-v1";
const LABEL = new TextEncoder().encode(HYBRID_KEM_COMBINER_LABEL);

export const KEM_PUBLIC_KEY_BYTES = 32 + 1184;   // x25519 pub + ML-KEM-768 public key
export const KEM_PRIVATE_KEY_BYTES = 32 + 2400;  // x25519 priv + ML-KEM-768 secret key
export const MLKEM_CT_BYTES = 1088;              // ML-KEM-768 ciphertext

function requireLength(buf: Uint8Array, expected: number, what: string): Uint8Array {
  if (buf.length !== expected) {
    throw new Error(`Malformed ${what}: expected ${expected} bytes, got ${buf.length}`);
  }
  return buf;
}

/**
 * Deterministic KEM combiner contract shared with the reference Python engine.
 *
 * The shared secrets are the HKDF input key material. Both recipient public
 * keys are context-bound in HKDF info, followed by the versioned label. Keep
 * this ordering stable; a construction change requires a new label/version.
 */
export function combineHybridKemSharedSecrets(
  ssX25519: Uint8Array,
  ssMlKem: Uint8Array,
  ekX25519: Uint8Array,   // recipient's x25519 public key
  ekMlKem: Uint8Array,    // recipient's ML-KEM public key
): Uint8Array {
  requireLength(ssX25519, 32, "X25519 shared secret");
  requireLength(ssMlKem, 32, "ML-KEM shared secret");
  requireLength(ekX25519, 32, "X25519 recipient public key");
  requireLength(ekMlKem, 1184, "ML-KEM recipient public key");

  const ikm = new Uint8Array(ssX25519.length + ssMlKem.length);
  ikm.set(ssX25519);
  ikm.set(ssMlKem, ssX25519.length);

  const info = new Uint8Array(ekX25519.length + ekMlKem.length + LABEL.length);
  info.set(ekX25519);
  info.set(ekMlKem, ekX25519.length);
  info.set(LABEL, ekX25519.length + ekMlKem.length);

  return hkdf(sha256, ikm, undefined, info, 32);
}

export function hybridKemGenerateKeyPair(): HybridKEMKeyPair {
  const x25519Priv = randomBytes(32);
  const x25519Pub = x25519.getPublicKey(x25519Priv);
  const { publicKey: mlKemPub, secretKey: mlKemSk } = ml_kem768.keygen();

  return {
    publicKey: { x25519: x25519Pub, mlKem: mlKemPub },
    secretKey: { x25519: x25519Priv, mlKem: mlKemSk },
  };
}

export function hybridKemEncapsulate(recipientPub: HybridKEMPublicKey): {
  sharedSecret: Uint8Array;
  ciphertext: HybridCiphertext;
} {
  const ephemeralX25519Priv = randomBytes(32);
  const ephemeralX25519Pub = x25519.getPublicKey(ephemeralX25519Priv);
  const ssX25519 = x25519.getSharedSecret(ephemeralX25519Priv, recipientPub.x25519);

  const { cipherText: mlKemCt, sharedSecret: ssMlKem } = ml_kem768.encapsulate(recipientPub.mlKem);

  const sharedSecret = combineHybridKemSharedSecrets(
    ssX25519, ssMlKem,
    recipientPub.x25519, recipientPub.mlKem
  );

  return {
    sharedSecret,
    ciphertext: { x25519EphemeralPub: ephemeralX25519Pub, mlKemCt },
  };
}

export function hybridKemDecapsulate(
  recipientSk: HybridKEMPrivateKey,
  recipientPub: HybridKEMPublicKey,
  ciphertext: HybridCiphertext,
): Uint8Array {
  requireLength(ciphertext.mlKemCt, MLKEM_CT_BYTES, "ML-KEM ciphertext");
  const ssX25519 = x25519.getSharedSecret(
    recipientSk.x25519,
    ciphertext.x25519EphemeralPub
  );
  const ssMlKem = ml_kem768.decapsulate(ciphertext.mlKemCt, recipientSk.mlKem);

  return combineHybridKemSharedSecrets(
    ssX25519, ssMlKem,
    recipientPub.x25519, recipientPub.mlKem
  );
}

export function serializePublicKey(pk: HybridKEMPublicKey): string {
  const combined = new Uint8Array(pk.x25519.length + pk.mlKem.length);
  combined.set(pk.x25519);
  combined.set(pk.mlKem, pk.x25519.length);
  return Buffer.from(combined).toString("base64url");
}

export function serializePrivateKey(sk: HybridKEMPrivateKey): string {
  const combined = new Uint8Array(sk.x25519.length + sk.mlKem.length);
  combined.set(sk.x25519);
  combined.set(sk.mlKem, sk.x25519.length);
  return Buffer.from(combined).toString("base64url");
}

export function deserializePublicKey(encoded: string): HybridKEMPublicKey {
  const buf = requireLength(Buffer.from(encoded, "base64url"), KEM_PUBLIC_KEY_BYTES, "hybrid KEM public key");
  return {
    x25519: buf.subarray(0, 32),
    mlKem: buf.subarray(32),
  };
}

export function deserializePrivateKey(encoded: string): HybridKEMPrivateKey {
  const buf = requireLength(Buffer.from(encoded, "base64url"), KEM_PRIVATE_KEY_BYTES, "hybrid KEM private key");
  return {
    x25519: buf.subarray(0, 32),
    mlKem: buf.subarray(32),
  };
}
