import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-auth";
import { kmsListKeysDueForRotation, kmsRedactedView } from "@/lib/kms/key-store";
import { policyGet } from "@/lib/policy";

export const GET = withAuth(async (_req, { tenant }) => {
  const due = await kmsListKeysDueForRotation(tenant.tenant_id);
  const policy = await policyGet(tenant.tenant_id);
  return NextResponse.json({
    items: due.map(kmsRedactedView),
    total: due.length,
    rotation_interval_days: policy?.rotation_interval_days ?? null,
  });
});
