import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api-auth";
import { kmsGetKey, kmsGetPrivateKey } from "@/lib/kms/key-store";
import {
  hybridKemDecapsulate,
  deserializePublicKey,
  deserializePrivateKey,
} from "@/lib/crypto";
import { auditLog } from "@/lib/audit";

const DecapsulateSchema = z.object({
  key_id: z.string().min(1),
  ciphertext: z.object({
    x25519_ephemeral_pub: z.string().min(1),
    ml_kem_ct: z.string().min(1),
  }),
});

export const POST = withAuth(async (req, { tenant, apiKey, sourceIp }) => {
  const start = performance.now();
  try {
    const body = await req.json();
    const parsed = DecapsulateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", detail: parsed.error.flatten() }, { status: 422 });
    }

    const kv = await kmsGetKey(parsed.data.key_id, tenant.tenant_id);
    if (!kv) return NextResponse.json({ error: "Key not found" }, { status: 404 });
    if (kv.key_type !== "kem") return NextResponse.json({ error: "Key is not a KEM key" }, { status: 400 });

    const privKeyEncoded = await kmsGetPrivateKey(parsed.data.key_id, tenant.tenant_id);
    if (!privKeyEncoded) return NextResponse.json({ error: "Private key unavailable" }, { status: 403 });

    const recipientPub = deserializePublicKey(kv.public_key);
    const recipientSk = deserializePrivateKey(privKeyEncoded);
    const { x25519_ephemeral_pub, ml_kem_ct } = parsed.data.ciphertext;

    const sharedSecret = hybridKemDecapsulate(
      recipientSk,
      recipientPub,
      {
        x25519EphemeralPub: Buffer.from(x25519_ephemeral_pub, "base64url"),
        mlKemCt: Buffer.from(ml_kem_ct, "base64url"),
      }
    );

    const latencyMs = performance.now() - start;

    await auditLog({
      tenant_id: tenant.tenant_id,
      api_key: apiKey,
      action: "crypto.decapsulate",
      resource_id: parsed.data.key_id,
      outcome: "success",
      source_ip: sourceIp,
      user_agent: req.headers.get("user-agent"),
      details: { algo_suite: kv.algo_suite, latency_ms: Math.round(latencyMs) },
    });

    return NextResponse.json({
      shared_secret: Buffer.from(sharedSecret).toString("base64url"),
      algo_suite: kv.algo_suite,
      key_id: kv.key_id,
      latency_ms: Math.round(latencyMs),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Decapsulation failed" },
      { status: 500 }
    );
  }
});
