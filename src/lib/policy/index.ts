import { randomBytes } from "node:crypto";

export type CryptoPolicy = {
  policy_id: string;
  tenant_id: string;
  kem_suite: "X25519+ML-KEM-768";
  sig_suite: "Ed25519+ML-DSA-65";
  allow_classical_fallback: boolean;
  rotation_interval_days: number;
  updated_at: string;
};

export type PolicyInput = Pick<
  CryptoPolicy,
  "kem_suite" | "sig_suite" | "allow_classical_fallback" | "rotation_interval_days"
>;

// In-memory store, same lifecycle as the KMS store (production: Neon PostgreSQL)
const policyByTenant = new Map<string, CryptoPolicy>();

export function policyGet(tenantId: string): CryptoPolicy | null {
  return policyByTenant.get(tenantId) ?? null;
}

export function policyUpsert(tenantId: string, input: PolicyInput): { policy: CryptoPolicy; created: boolean } {
  const existing = policyByTenant.get(tenantId);
  const policy: CryptoPolicy = {
    policy_id: existing?.policy_id ?? `pol_${randomBytes(6).toString("hex")}`,
    tenant_id: tenantId,
    ...input,
    updated_at: new Date().toISOString(),
  };
  policyByTenant.set(tenantId, policy);
  return { policy, created: !existing };
}
