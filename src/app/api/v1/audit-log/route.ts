import { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-auth";
import { auditQuery } from "@/lib/audit";

export const GET = withAuth(async (req, { tenant }) => {
  const url = new URL(req.url);
  const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "50"), 200);
  const offset = parseInt(url.searchParams.get("offset") ?? "0");
  const action = url.searchParams.get("action") as Parameters<typeof auditQuery>[0]["action"] | null;
  const resource_id = url.searchParams.get("resource_id") ?? undefined;

  const result = auditQuery({
    tenant_id: tenant.tenant_id,
    action: action ?? undefined,
    resource_id,
    limit,
    offset,
  });

  return NextResponse.json({
    items: result.items,
    total: result.total,
    limit,
    offset,
    has_more: offset + limit < result.total,
  });
});
