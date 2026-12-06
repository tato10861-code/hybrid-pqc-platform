import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";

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

const memoryPolicies = new Map<string, CryptoPolicy>();

const iso = (v: unknown) => new Date(v as string).toISOString();

function fromRow(r: Record<string, unknown>): CryptoPolicy {
  return {
    policy_id: r.policy_id as string,
    tenant_id: r.tenant_id as string,
    kem_suite: r.kem_suite as CryptoPolicy["kem_suite"],
    sig_suite: r.sig_suite as CryptoPolicy["sig_suite"],
    allow_classical_fallback: Boolean(r.allow_classical_fallback),
    rotation_interval_days: Number(r.rotation_interval_days),
    updated_at: iso(r.updated_at),
  };
}

export async function policyGet(tenantId: string): Promise<CryptoPolicy | null> {
  const sql = await db();
  if (!sql) return memoryPolicies.get(tenantId) ?? null;
  const rows = await sql`SELECT * FROM pqc_policies WHERE tenant_id = ${tenantId}`;
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function policyUpsert(
  tenantId: string,
  input: PolicyInput
): Promise<{ policy: CryptoPolicy; created: boolean }> {
  const sql = await db();
  const existing = await policyGet(tenantId);
  const policy: CryptoPolicy = {
    policy_id: existing?.policy_id ?? `pol_${randomBytes(6).toString("hex")}`,
    tenant_id: tenantId,
    ...input,
    updated_at: new Date().toISOString(),
  };
  if (!sql) {
    memoryPolicies.set(tenantId, policy);
  } else {
    await sql`INSERT INTO pqc_policies (tenant_id, policy_id, kem_suite, sig_suite,
        allow_classical_fallback, rotation_interval_days, updated_at)
      VALUES (${policy.tenant_id}, ${policy.policy_id}, ${policy.kem_suite}, ${policy.sig_suite},
        ${policy.allow_classical_fallback}, ${policy.rotation_interval_days}, ${policy.updated_at}::timestamptz)
      ON CONFLICT (tenant_id) DO UPDATE SET kem_suite = EXCLUDED.kem_suite,
        sig_suite = EXCLUDED.sig_suite,
        allow_classical_fallback = EXCLUDED.allow_classical_fallback,
        rotation_interval_days = EXCLUDED.rotation_interval_days,
        updated_at = EXCLUDED.updated_at`;
  }
  return { policy, created: !existing };
}
