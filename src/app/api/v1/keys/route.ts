import { NextResponse } from "next/server";
import { requireWritable, withAuth } from "@/lib/api-auth";
import { kmsCreateKey, kmsListKeys, kmsRedactedView } from "@/lib/kms/key-store";
import { CreateKeySchema } from "@/lib/kms/key-request";
import { auditLog } from "@/lib/audit";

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
