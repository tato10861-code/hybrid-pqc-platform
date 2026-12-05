import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { tenantCreate } from "@/lib/tenancy";
import { auditLog } from "@/lib/audit";

const CreateTenantSchema = z.object({
  name: z.string().min(2).max(100),
  api_key: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateTenantSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", detail: parsed.error.flatten() }, { status: 422 });
    }

    const tenant = tenantCreate(parsed.data.name, parsed.data.api_key);

    auditLog({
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
        api_key: tenant.api_key,
        plan: tenant.plan,
        created_at: tenant.created_at,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
