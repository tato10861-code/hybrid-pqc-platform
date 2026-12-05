import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-auth";
import { kmsListKeys } from "@/lib/kms/key-store";
import { auditStats, auditQuery } from "@/lib/audit";
import { ALGO_SUITES } from "@/lib/crypto";

export const GET = withAuth(async (_req, { tenant }) => {
  const keys = await kmsListKeys(tenant.tenant_id);
  const stats = await auditStats(tenant.tenant_id);
  const recentOps = await auditQuery({ tenant_id: tenant.tenant_id, limit: 10 });

  const keysByState = {
    active: keys.filter((k) => k.state === "active").length,
    verify_only: keys.filter((k) => k.state === "verify_only").length,
    revoked: keys.filter((k) => k.state === "revoked").length,
    retired: keys.filter((k) => k.state === "retired").length,
  };

  const supportedSuites = Object.entries(ALGO_SUITES).map(([id, s]) => ({
    id,
    label: s.label,
    type: s.type,
    nist_level: s.nistLevel,
    public_key_bytes: s.publicKeyBytes,
  }));

  return NextResponse.json({
    tenant_id: tenant.tenant_id,
    plan: tenant.plan,
    keys: {
      total: keys.length,
      by_state: keysByState,
    },
    audit: {
      total_events: stats.total,
      failures_24h: stats.failures_24h,
      by_action: stats.by_action,
    },
    recent_operations: recentOps.items.map((e) => ({
      event_id: e.event_id,
      action: e.action,
      resource_id: e.resource_id,
      outcome: e.outcome,
      timestamp: e.timestamp,
      details: e.details,
    })),
    supported_suites: supportedSuites,
    platform: {
      version: "1.0.0",
      standards: ["NIST FIPS 203 (ML-KEM)", "NIST FIPS 204 (ML-DSA)", "NIST FIPS 205 (SLH-DSA)"],
      hybrid_mode: "X25519+ML-KEM-768 / Ed25519+ML-DSA-65",
      ietf_draft: "draft-ounsworth-cfrg-kem-combiners",
    },
  });
});
