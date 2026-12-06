import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-auth";
import { auditExport, auditVerifyChain } from "@/lib/audit";

export const GET = withAuth(async (_req, { tenant }) => {
  const events = await auditExport(tenant.tenant_id);
  const chain = await auditVerifyChain();
  return NextResponse.json({
    format: "hybrid-pqc-audit-v1",
    tenant_id: tenant.tenant_id,
    exported_at: new Date().toISOString(),
    chain_scope: "global",
    chain,
    total: events.length,
    events,
  });
});
