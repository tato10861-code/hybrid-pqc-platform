# ADR-005 — External KMS/HSM Root Key Migration (AWS KMS / HashiCorp Vault Transit)

**Status:** Planned — required before onboarding customers with compliance obligations (SOC 2, ISO 27001, PCI-adjacent contracts).
**Related:** [ADR-003](ADR-003-identity-and-key-material.md) (current envelope design), [`docs/SECURITY_REVIEW.md`](../SECURITY_REVIEW.md) §4.

## Context

Today the platform seals tenant private keys with AES-256-GCM under a root KEK
(`PQC_MASTER_KEK_HEX`) held as an environment variable (see
`src/lib/kms/envelope.ts`, version byte `0x01`). This is a correct and
fail-closed design, but a process-resident environment secret has three
limitations that enterprise buyers audit for:

1. **No hardware root of trust** — the KEK lives in process memory on every instance.
2. **No centralized access logging** — seal/unseal operations are not attributable per-call to an external authority.
3. **No automated rotation** — KEK rotation is a manual runbook, not an audited API operation.

## Decision

Migrate the root key material to an external KMS while **keeping the envelope
format unchanged for data**, so migration is a re-wrap operation — never a
re-encryption of tenant data.

- **Primary target:** AWS KMS (KMS-managed symmetric key, `kms:Encrypt`/`kms:Decrypt` via IAM role).
- **Alternative target:** HashiCorp Vault Transit engine (self-hosted or HCP) for customers who require non-AWS roots.
- **Fallback (strictly scoped):** keep the current env-var KEK as version `0x01` for dev/self-hosted, never in production.

## Envelope versioning

| Version | Root material | Meaning |
|---|---|---|
| `0x01` | `PQC_MASTER_KEK_HEX` (env) | Current. Dev/self-hosted; migrated out of production. |
| `0x02` | AWS KMS data-key (envelope encryption: KMS wraps a per-blob DEK) | Production target. |

`openSecret`/`sealSecret` gain a version dispatch on the existing header byte:
`0x01` → local AES-256-GCM as today; `0x02` → KMS decrypt of the wrapped DEK,
then AES-256-GCM open. Old blobs are never rewritten in place; re-sealing is
an explicit, audited job (below).

## Migration phases

1. **Dual-read (no downtime).** Deploy `0x02` support. All new seals use KMS;
   reads still accept `0x01`. No tenant data is touched.
2. **Re-wrap job.** Background job per tenant: open with `0x01`, seal with
   `0x02`, verify round-trip, only then mark the row migrated (metadata flag).
   Atomic per key; abort-safe; every re-wrap writes a `key.reseal` audit event.
3. **Retire `0x01` in production.** Once zero `0x01` rows remain, remove the
   env KEK from production config (fail-closed stays: production refuses to
   boot with a `0x01`-only configuration).
4. **Evidence pack.** Export the KMS CloudTrail/Vault audit log covering the
   re-wrap window and attach it to the customer's compliance evidence.

## Operational non-negotiables

- The KMS key policy must restrict `Decrypt` to the platform's execution role only; no human principal.
- KMS key rotation (annual, automatic) is transparent because data keys are re-wrapped, not the master key itself.
- Blast radius of a KMS compromise equals the blast radius of today's env KEK — but detection is immediate (CloudTrail alarms) instead of silent.
- DR: losing the KMS key loses all sealed keys, exactly as losing `PQC_MASTER_KEK_HEX` today. Backups of KMS key material are the provider's responsibility under the KMS SLA — document this in the customer contract.

## Consequences

- Adds a hard dependency on AWS/Vault availability; crypto operations gain one network round-trip. Mitigation: per-instance DEK cache with short TTL (≤ 5 min) for decrypt-heavy paths, matching KMS service quotas.
- Removes `PQC_MASTER_KEK_HEX` from production threat surface.
- Makes KEK rotation an auditable API call instead of a manual runbook.
- Compliance checklists (SOC 2 CC6.1, ISO 27001 A.8.24) gain a concrete control: hardware/cloud-managed root with per-call audit logging.
