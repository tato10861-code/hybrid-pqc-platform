import { NextResponse } from "next/server";
import { z } from "zod";
import { requireWritable, withAuth } from "@/lib/api-auth";
import { kmsCreateKey, kmsListKeys, kmsRedactedView } from "@/lib/kms/key-store";
import { auditLog } from "@/lib/audit";

export const CreateKeySchema = z.object({
  key_type: z.enum(["kem", "sig"]),
  algo_suite: z.enum(["hybrid-kem-x25519-mlkem768", "hybrid-sig-ed25519-mldsa65"]),
  ttl_days: z.number().min(1).max(3650).optional(),
  metadata: z.record(z.string().max(128), z.string().max(256)).refine(
    (value) => Object.keys(value).length <= 32,
    "metadata cannot contain more than 32 entries",
  ).optional(),
}).superRefine((value, ctx) => {
  const expectedType = value.algo_suite.startsWith("hybrid-kem-") ? "kem" : "sig";
  if (value.key_type !== expectedType) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["key_type"],
      message: `key_type must be ${expectedType} for ${value.algo_suite}`,
    });
  }
});

export const POST = withAuth(async (req, { tenant, apiKey, sourceIp }) => {
  const denied = requireWritable(tenant);
  if (denied) return denied;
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
