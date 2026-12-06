import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = 0x01;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = 1 + NONCE_BYTES + TAG_BYTES;

let devKek: Buffer | null = null;

// Committed to the public repository for CI only; must never protect production data.
const PUBLIC_TEST_KEK_HEX = "aa0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";

type EnvRecord = Partial<Record<string, string>>;

export function resolveMasterKek(env: EnvRecord = process.env): Buffer {
  const hex = env.PQC_MASTER_KEK_HEX;
  if (hex) {
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      throw new Error("PQC_MASTER_KEK_HEX must be 64 hex characters (32 bytes)");
    }
    if (env.NODE_ENV === "production" && hex.toLowerCase() === PUBLIC_TEST_KEK_HEX) {
      throw new Error("PQC_MASTER_KEK_HEX is the public CI test key and cannot be used in production");
    }
    return Buffer.from(hex, "hex");
  }
  if (env.NODE_ENV === "production") {
    throw new Error("PQC_MASTER_KEK_HEX is required in production");
  }
  devKek ??= randomBytes(32);
  return devKek;
}

// AES-256-GCM sealing; aad binds the ciphertext to its owner (tenant and key id).
// Layout: version (1) | nonce (12) | tag (16) | ciphertext, base64url-encoded.
export function sealSecret(plaintext: string, aad: string, kek: Buffer = resolveMasterKek()): string {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", kek, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), nonce, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

export function openSecret(sealed: string, aad: string, kek: Buffer = resolveMasterKek()): string {
  const buf = Buffer.from(sealed, "base64url");
  if (buf.length < HEADER_BYTES || buf[0] !== VERSION) {
    throw new Error("Malformed sealed secret");
  }
  const nonce = buf.subarray(1, 1 + NONCE_BYTES);
  const tag = buf.subarray(1 + NONCE_BYTES, HEADER_BYTES);
  const ciphertext = buf.subarray(HEADER_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", kek, nonce, { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
