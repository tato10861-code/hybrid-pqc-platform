import { NextResponse } from "next/server";
import { z } from "zod";
import { requireWritable, withAuth } from "@/lib/api-auth";
import { kmsRotateKey, kmsRedactedView } from "@/lib/kms/key-store";
import { auditLog } from "@/lib/audit";

const RotateSchema = z.object({ key_id: z.string().min(1) });

export const POST = withAuth(async (req, { tenant, apiKey, sourceIp }) => {
  const denied = requireWritable(tenant);
  if (denied) return denied;
  try {
    const body = await req.json();
    const parsed = RotateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", detail: parsed.error.flatten() }, { status: 422 });
    }

    const { oldKey, newKey } = await kmsRotateKey(parsed.data.key_id, tenant.tenant_id);

    await auditLog({
      tenant_id: tenant.tenant_id,
      api_key: apiKey,
      action: "key.rotate",
      resource_id: parsed.data.key_id,
      outcome: "success",
      source_ip: sourceIp,
      user_agent: req.headers.get("user-agent"),
      details: { new_key_id: newKey.key_id, old_state: "verify_only" },
    });

    return NextResponse.json({
      old_key: kmsRedactedView(oldKey),
      new_key: kmsRedactedView(newKey),
      rotated_at: new Date().toISOString(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Rotation failed" },
      { status: 400 }
    );
  }
});
