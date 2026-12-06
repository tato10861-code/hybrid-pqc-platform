import { NextResponse } from "next/server";
import { requireWritable, withAuth } from "@/lib/api-auth";
import {
  kmsListKeysDueForRotation,
  kmsRedactedView,
  kmsRotateKey,
} from "@/lib/kms/key-store";
import { auditLog } from "@/lib/audit";

const MAX_SWEEP = 25;

/**
 * Executes rotation for every active key that is expired or older than the
 * tenant policy's rotation_interval_days. Designed to be called by an external
 * scheduler (cron / queue) with the tenant API key; bounded per invocation so
 * a backlog cannot turn one call into an unbounded job.
 */
export const POST = withAuth(async (req, { tenant, apiKey, sourceIp }) => {
  const denied = requireWritable(tenant);
  if (denied) return denied;

  const due = (await kmsListKeysDueForRotation(tenant.tenant_id)).slice(0, MAX_SWEEP);
  const rotated: Array<Record<string, unknown>> = [];
  const failed: Array<{ key_id: string; error: string }> = [];

  for (const kv of due) {
    try {
      const { oldKey, newKey } = await kmsRotateKey(kv.key_id, tenant.tenant_id);
      rotated.push({
        old_key_id: oldKey.key_id,
        new_key: kmsRedactedView(newKey),
        reason: "rotation_policy",
      });
      await auditLog({
        tenant_id: tenant.tenant_id,
        api_key: apiKey,
        action: "key.rotate",
        resource_id: kv.key_id,
        outcome: "success",
        source_ip: sourceIp,
        user_agent: req.headers.get("user-agent"),
        details: { new_key_id: newKey.key_id, trigger: "scheduled_sweep" },
      });
    } catch (err: unknown) {
      failed.push({
        key_id: kv.key_id,
        error: err instanceof Error ? err.message : "Rotation failed",
      });
    }
  }

  return NextResponse.json({
    due_total: due.length,
    rotated_count: rotated.length,
    failed_count: failed.length,
    truncated: due.length === MAX_SWEEP,
    rotated,
    failed,
  });
});
