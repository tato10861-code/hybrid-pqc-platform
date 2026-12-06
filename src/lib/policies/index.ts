import { randomUUID } from "node:crypto";

type Policy = {
  policy_id: string;
  tenant_id: string;
  kem_suite: "X25519+ML-KEM-768";
  sig_suite: "Ed25519+ML-DSA-65";
  allow_classical_fallback: boolean;
  rotation_interval_days: number;
  updated_at: string;
};

const policies = new Map<string, Policy>();

export function getPolicy(tenantId: string): Policy {
  const existing = policies.get(tenantId);
  if (existing) return existing;
  const policy: Policy = {
    policy_id: `pol_${randomUUID().replaceAll("-", "").slice(0, 16)}`,
    tenant_id: tenantId,
    kem_suite: "X25519+ML-KEM-768",
    sig_suite: "Ed25519+ML-DSA-65",
    allow_classical_fallback: false,
    rotation_interval_days: 90,
    updated_at: new Date().toISOString(),
  };
  policies.set(tenantId, policy);
  return policy;
}

export function updatePolicy(tenantId: string, changes: Pick<Policy, "allow_classical_fallback" | "rotation_interval_days">): Policy {
  const updated = { ...getPolicy(tenantId), ...changes, updated_at: new Date().toISOString() };
  policies.set(tenantId, updated);
  return updated;
}
