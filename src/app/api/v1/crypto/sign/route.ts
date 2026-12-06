import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api-auth";
import { kmsGetKey, kmsGetPrivateKey } from "@/lib/kms/key-store";
import {
  hybridSign,
  deserializeSigPrivateKey,
  serializeSignature,
} from "@/lib/crypto";
import { auditLog } from "@/lib/audit";

const SignSchema = z.object({
  key_id: z.string().min(1),
  message: z.string().min(1),  // base64url encoded
});

export const POST = withAuth(async (req, { tenant, apiKey, sourceIp }) => {
  const start = performance.now();
  try {
    const body = await req.json();
    const parsed = SignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", detail: parsed.error.flatten() }, { status: 422 });
    }

    const kv = await kmsGetKey(parsed.data.key_id, tenant.tenant_id);
    if (!kv) return NextResponse.json({ error: "Key not found" }, { status: 404 });
    if (kv.key_type !== "sig") return NextResponse.json({ error: "Key is not a signing key" }, { status: 400 });
    if (kv.state !== "active") return NextResponse.json({ error: "Key is not active for signing" }, { status: 400 });

    const privKeyEncoded = await kmsGetPrivateKey(parsed.data.key_id, tenant.tenant_id);
    if (!privKeyEncoded) return NextResponse.json({ error: "Private key unavailable" }, { status: 403 });

    const message = Buffer.from(parsed.data.message, "base64url");
    const sk = deserializeSigPrivateKey(privKeyEncoded);
    const sig = hybridSign(message, sk);
    const sigEncoded = serializeSignature(sig);

    const latencyMs = performance.now() - start;

    await auditLog({
      tenant_id: tenant.tenant_id,
      api_key: apiKey,
      action: "crypto.sign",
      resource_id: parsed.data.key_id,
      outcome: "success",
      source_ip: sourceIp,
      user_agent: req.headers.get("user-agent"),
      details: {
        algo_suite: kv.algo_suite,
        message_len: message.length,
        latency_ms: Math.round(latencyMs),
      },
    });

    return NextResponse.json({
      signature: sigEncoded,
      algo_suite: kv.algo_suite,
      key_id: kv.key_id,
      public_key: kv.public_key,
      latency_ms: Math.round(latencyMs),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Signing failed" },
      { status: 500 }
    );
  }
});
