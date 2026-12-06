import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { tenantCreate } from "@/lib/tenancy";
import { withAuth } from "@/lib/api-auth";
import { auditLog } from "@/lib/audit";

const CreateTenantSchema = z.object({
  name: z.string().min(2).max(100),
});

export async function POST(req: NextRequest) {
  try {
    const provisioningSecret = process.env.PROVISIONING_SECRET;
    const presentedSecret = req.headers.get("x-provisioning-secret") ?? "";
    const secretsMatch =
      !!provisioningSecret &&
      presentedSecret.length === provisioningSecret.length &&
      timingSafeEqual(Buffer.from(presentedSecret), Buffer.from(provisioningSecret));
    if (!secretsMatch) {
      return NextResponse.json({ error: "Provisioning is restricted", code: "FORBIDDEN" }, { status: 403 });
    }
    const body = await req.json();
    const parsed = CreateTenantSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", detail: parsed.error.flatten() }, { status: 422 });
    }

    const { tenant, apiKey } = await tenantCreate(parsed.data.name);

    await auditLog({
      tenant_id: tenant.tenant_id,
      actor_id: "system",
      action: "tenant.create",
      resource_id: tenant.tenant_id,
      outcome: "success",
      source_ip: req.headers.get("x-forwarded-for") ?? null,
      user_agent: req.headers.get("user-agent"),
      details: { name: tenant.name },
    });

    return NextResponse.json(
      {
        tenant_id: tenant.tenant_id,
        name: tenant.name,
        api_key: apiKey,
        plan: tenant.plan,
        created_at: tenant.created_at,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export const GET = withAuth(async (_req, { tenant }) =>
  NextResponse.json({
    tenant_id: tenant.tenant_id,
    name: tenant.name,
    plan: tenant.plan,
    read_only: tenant.read_only,
    rate_limit_rpm: tenant.rate_limit_rpm,
  })
);
