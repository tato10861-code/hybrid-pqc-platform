import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api-auth";
import { kmsGetKey } from "@/lib/kms/key-store";
import {
  hybridVerify,
  deserializeSigPublicKey,
  deserializeSignature,
} from "@/lib/crypto";
import { auditLog } from "@/lib/audit";

const VerifySchema = z.object({
  key_id: z.string().min(1),
  message: z.string().min(1),    // base64url
  signature: z.string().min(1),  // base64url composite
});

export const POST = withAuth(async (req, { tenant, apiKey, sourceIp }) => {
  const start = performance.now();
  try {
    const body = await req.json();
    const parsed = VerifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", detail: parsed.error.flatten() }, { status: 422 });
    }

    const kv = kmsGetKey(parsed.data.key_id, tenant.tenant_id);
    if (!kv) return NextResponse.json({ error: "Key not found" }, { status: 404 });
    if (kv.key_type !== "sig") return NextResponse.json({ error: "Key is not a signing key" }, { status: 400 });
    // Allow verify_only keys — that's their purpose
    if (kv.state === "revoked" || kv.state === "retired") {
      return NextResponse.json({ error: "Key has been revoked" }, { status: 400 });
    }

    const message = Buffer.from(parsed.data.message, "base64url");
    const pk = deserializeSigPublicKey(kv.public_key);
    const sig = deserializeSignature(parsed.data.signature);

    const valid = hybridVerify(message, sig, pk);
    const latencyMs = performance.now() - start;

    auditLog({
      tenant_id: tenant.tenant_id,
      api_key: apiKey,
      action: "crypto.verify",
      resource_id: parsed.data.key_id,
      outcome: "success",
      source_ip: sourceIp,
      user_agent: req.headers.get("user-agent"),
      details: { valid, latency_ms: Math.round(latencyMs) },
    });

    return NextResponse.json({
      valid,
      algo_suite: kv.algo_suite,
      key_id: kv.key_id,
      key_state: kv.state,
      latency_ms: Math.round(latencyMs),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Verification failed" },
      { status: 500 }
    );
  }
});
