import { NextResponse } from "next/server";
import { z } from "zod";
import { requireWritable, withAuth } from "@/lib/api-auth";
import { policyGet, policyUpsert } from "@/lib/policy";
import { auditLog } from "@/lib/audit";

const PolicySchema = z.object({
  kem_suite: z.literal("X25519+ML-KEM-768").default("X25519+ML-KEM-768"),
  sig_suite: z.literal("Ed25519+ML-DSA-65").default("Ed25519+ML-DSA-65"),
  allow_classical_fallback: z.boolean().default(false),
  rotation_interval_days: z.number().int().min(1).max(3650).default(90),
});

export const GET = withAuth(async (_req, { tenant }) => {
  const policy = policyGet(tenant.tenant_id);
  if (!policy) {
    return NextResponse.json({ error: "No policy configured", code: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json(policy);
});

export const POST = withAuth(async (req, { tenant, apiKey, sourceIp }) => {
  const denied = requireWritable(tenant);
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = PolicySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", detail: parsed.error.flatten() }, { status: 422 });
    }

    const { policy, created } = await policyUpsert(tenant.tenant_id, parsed.data);

    await auditLog({
      tenant_id: tenant.tenant_id,
      api_key: apiKey,
      action: created ? "policy.create" : "policy.update",
      resource_id: policy.policy_id,
      outcome: "success",
      source_ip: sourceIp,
      user_agent: req.headers.get("user-agent"),
      details: { allow_classical_fallback: policy.allow_classical_fallback },
    });

    return NextResponse.json(policy, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
});
