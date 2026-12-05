/**
 * Hybrid Digital Signatures: Ed25519 + ML-DSA-65
 * Composite signature = concat(len_ed || ed25519_sig || len_mldsa || mldsa_sig)
 * Both must verify independently for composite verification to pass.
 */

import { ml_dsa65 as mlDsa65 } from "@noble/post-quantum/ml-dsa.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { randomBytes } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";

export type HybridSigPublicKey = {
  ed25519: Uint8Array;   // 32 bytes
  mlDsa: Uint8Array;     // 1952 bytes (ML-DSA-65)
};

export type HybridSigPrivateKey = {
  ed25519: Uint8Array;   // 32 bytes seed
  mlDsa: Uint8Array;     // 4032 bytes (ML-DSA-65)
};

export type HybridKeyPair = {
  publicKey: HybridSigPublicKey;
  secretKey: HybridSigPrivateKey;
};

export type HybridSignature = {
  ed25519Sig: Uint8Array;   // 64 bytes
  mlDsaSig: Uint8Array;     // 3309 bytes (ML-DSA-65)
};

function encodeUint16BE(n: number): Uint8Array {
  return new Uint8Array([(n >> 8) & 0xff, n & 0xff]);
}

function decodeUint16BE(buf: Uint8Array, offset: number): number {
  return (buf[offset] << 8) | buf[offset + 1];
}

export function hybridSigGenerateKeyPair(): HybridKeyPair {
  const edSeed = randomBytes(32);
  const edPub = ed25519.getPublicKey(edSeed);

  const { publicKey: mlDsaPub, secretKey: mlDsaSk } = mlDsa65.keygen();

  return {
    publicKey: { ed25519: edPub, mlDsa: mlDsaPub },
    secretKey: { ed25519: edSeed, mlDsa: mlDsaSk },
  };
}

export function hybridSign(
  message: Uint8Array,
  sk: HybridSigPrivateKey,
): HybridSignature {
  const msgHash = sha256(message);
  const edSig = ed25519.sign(msgHash, sk.ed25519);
  const mlDsaSig = mlDsa65.sign(sk.mlDsa, msgHash);

  return { ed25519Sig: edSig, mlDsaSig };
}

export function hybridVerify(
  message: Uint8Array,
  sig: HybridSignature,
  pk: HybridSigPublicKey,
): boolean {
  try {
    const msgHash = sha256(message);
    const edOk = ed25519.verify(sig.ed25519Sig, msgHash, pk.ed25519);
    const mlDsaOk = mlDsa65.verify(pk.mlDsa, msgHash, sig.mlDsaSig);
    return edOk && mlDsaOk;
  } catch {
    return false;
  }
}

export function serializeSignature(sig: HybridSignature): string {
  const edLen = encodeUint16BE(sig.ed25519Sig.length);
  const mlLen = encodeUint16BE(sig.mlDsaSig.length);
  const total = 2 + sig.ed25519Sig.length + 2 + sig.mlDsaSig.length;
  const buf = new Uint8Array(total);
  let off = 0;
  buf.set(edLen, off); off += 2;
  buf.set(sig.ed25519Sig, off); off += sig.ed25519Sig.length;
  buf.set(mlLen, off); off += 2;
  buf.set(sig.mlDsaSig, off);
  return Buffer.from(buf).toString("base64url");
}

export function deserializeSignature(encoded: string): HybridSignature {
  const buf = Buffer.from(encoded, "base64url");
  if (buf.length < 4) throw new Error("Invalid hybrid signature envelope");
  let off = 0;
  const edLen = decodeUint16BE(buf, off); off += 2;
  if (edLen !== 64 || off + edLen + 2 > buf.length) throw new Error("Invalid Ed25519 signature length");
  const ed25519Sig = buf.subarray(off, off + edLen); off += edLen;
  const mlLen = decodeUint16BE(buf, off); off += 2;
  if (mlLen !== 3309 || off + mlLen !== buf.length) throw new Error("Invalid ML-DSA-65 signature length");
  const mlDsaSig = buf.subarray(off, off + mlLen);
  return { ed25519Sig, mlDsaSig };
}

export function serializeSigPublicKey(pk: HybridSigPublicKey): string {
  const combined = new Uint8Array(pk.ed25519.length + pk.mlDsa.length);
  combined.set(pk.ed25519);
  combined.set(pk.mlDsa, pk.ed25519.length);
  return Buffer.from(combined).toString("base64url");
}

export function serializeSigPrivateKey(sk: HybridSigPrivateKey): string {
  const combined = new Uint8Array(sk.ed25519.length + sk.mlDsa.length);
  combined.set(sk.ed25519);
  combined.set(sk.mlDsa, sk.ed25519.length);
  return Buffer.from(combined).toString("base64url");
}

export function deserializeSigPublicKey(encoded: string): HybridSigPublicKey {
  const buf = Buffer.from(encoded, "base64url");
  if (buf.length !== 32 + 1952) throw new Error("Invalid ML-DSA-65 public key length");
  return {
    ed25519: buf.subarray(0, 32),
    mlDsa: buf.subarray(32),
  };
}

export function deserializeSigPrivateKey(encoded: string): HybridSigPrivateKey {
  const buf = Buffer.from(encoded, "base64url");
  if (buf.length !== 32 + 4032) throw new Error("Invalid ML-DSA-65 private key length");
  return {
    ed25519: buf.subarray(0, 32),
    mlDsa: buf.subarray(32),
  };
}
