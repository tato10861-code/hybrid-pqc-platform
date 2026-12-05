import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api-auth";
import { kmsGetKey, kmsKeyIsExpired } from "@/lib/kms/key-store";
import {
  hybridKemEncapsulate,
  deserializePublicKey,
} from "@/lib/crypto";
import { auditLog } from "@/lib/audit";

const EncapsulateSchema = z.object({
  key_id: z.string().min(1),
});

export const POST = withAuth(async (req, { tenant, apiKey, sourceIp }) => {
  const start = performance.now();
  try {
    const body = await req.json();
    const parsed = EncapsulateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", detail: parsed.error.flatten() }, { status: 422 });
    }

    const kv = await kmsGetKey(parsed.data.key_id, tenant.tenant_id);
    if (!kv) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }
    if (kv.key_type !== "kem") {
      return NextResponse.json({ error: "Key is not a KEM key" }, { status: 400 });
    }
    if (kmsKeyIsExpired(kv)) return NextResponse.json({ error: "Key has expired" }, { status: 410 });
    if (kv.state === "revoked" || kv.state === "retired") {
      return NextResponse.json({ error: "Key is not available for encapsulation" }, { status: 400 });
    }

    const recipientPub = deserializePublicKey(kv.public_key);
    const { sharedSecret, ciphertext } = hybridKemEncapsulate(recipientPub);

    const latencyMs = performance.now() - start;

    await auditLog({
      tenant_id: tenant.tenant_id,
      api_key: apiKey,
      action: "crypto.encapsulate",
      resource_id: parsed.data.key_id,
      outcome: "success",
      source_ip: sourceIp,
      user_agent: req.headers.get("user-agent"),
      details: { algo_suite: kv.algo_suite, latency_ms: Math.round(latencyMs) },
    });

    return NextResponse.json({
      shared_secret: Buffer.from(sharedSecret).toString("base64url"),
      ciphertext: {
        x25519_ephemeral_pub: Buffer.from(ciphertext.x25519EphemeralPub).toString("base64url"),
        ml_kem_ct: Buffer.from(ciphertext.mlKemCt).toString("base64url"),
      },
      algo_suite: kv.algo_suite,
      key_id: kv.key_id,
      latency_ms: Math.round(latencyMs),
    });
  } catch {
    return NextResponse.json({ error: "Encapsulation failed" }, { status: 500 });
  }
});
