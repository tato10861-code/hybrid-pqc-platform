import { NextRequest, NextResponse } from "next/server";
import { requireWritable, withAuth } from "@/lib/api-auth";
import { kmsGetKey, kmsRevokeKey, kmsRedactedView } from "@/lib/kms/key-store";
import { auditLog } from "@/lib/audit";
import { z } from "zod";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  return withAuth(async (_req, { tenant }) => {
    const { id } = await params;
    const kv = await kmsGetKey(id, tenant.tenant_id);
    if (!kv) return NextResponse.json({ error: "Key not found" }, { status: 404 });
    await auditLog({
      tenant_id: tenant.tenant_id,
      action: "key.read",
      resource_id: id,
      outcome: "success",
      source_ip: _req.headers.get("x-forwarded-for") ?? null,
      user_agent: _req.headers.get("user-agent"),
      details: {},
    });
    return NextResponse.json(kmsRedactedView(kv));
  })(req);
}

const RevokeSchema = z.object({ reason: z.string().min(1).max(500) });

export async function DELETE(req: NextRequest, { params }: Params) {
  return withAuth(async (_req, { tenant, apiKey, sourceIp }) => {
    const denied = requireWritable(tenant);
    if (denied) return denied;
    const { id } = await params;
    try {
      const body = await _req.json().catch(() => ({}));
      const parsed = RevokeSchema.safeParse(body);
      const reason = parsed.success ? parsed.data.reason : "API revocation";
      const kv = await kmsRevokeKey(id, tenant.tenant_id, reason);
      await auditLog({
        tenant_id: tenant.tenant_id,
        api_key: apiKey,
        action: "key.revoke",
        resource_id: id,
        outcome: "success",
        source_ip: sourceIp,
        user_agent: _req.headers.get("user-agent"),
        details: { reason },
      });
      return NextResponse.json(kmsRedactedView(kv));
    } catch (err: unknown) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to revoke key" },
        { status: 400 }
      );
    }
  })(req);
}
