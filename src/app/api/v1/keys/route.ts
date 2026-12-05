import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api-auth";
import { kmsCreateKey, kmsListKeys, kmsRedactedView } from "@/lib/kms/key-store";
import { auditLog } from "@/lib/audit";

const CreateKeySchema = z.object({
  key_type: z.enum(["kem", "sig"]),
  algo_suite: z.enum(["hybrid-kem-x25519-mlkem768", "hybrid-sig-ed25519-mldsa65"]),
  ttl_days: z.number().int().min(1).max(3650).optional(),
  metadata: z.record(z.string().max(64), z.string().max(256)).refine((value) => Object.keys(value).length <= 20).optional(),
}).superRefine((value, ctx) => {
  const expected = value.key_type === "kem" ? "hybrid-kem-x25519-mlkem768" : "hybrid-sig-ed25519-mldsa65";
  if (value.algo_suite !== expected) ctx.addIssue({ code: "custom", path: ["algo_suite"], message: "key_type and algo_suite must match" });
});

export const POST = withAuth(async (req, { tenant, apiKey, sourceIp }) => {
  try {
    const body = await req.json();
    const parsed = CreateKeySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", detail: parsed.error.flatten() }, { status: 422 });
    }

    const kv = await kmsCreateKey({ tenant_id: tenant.tenant_id, ...parsed.data });

    await auditLog({
      tenant_id: tenant.tenant_id,
      api_key: apiKey,
      action: "key.create",
      resource_id: kv.key_id,
      outcome: "success",
      source_ip: sourceIp,
      user_agent: req.headers.get("user-agent"),
      details: { algo_suite: kv.algo_suite, key_type: kv.key_type },
    });

    return NextResponse.json(kmsRedactedView(kv), { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
});

export const GET = withAuth(async (_req, { tenant }) => {
  const keys = (await kmsListKeys(tenant.tenant_id)).map(kmsRedactedView);
  return NextResponse.json({ items: keys, total: keys.length });
});
