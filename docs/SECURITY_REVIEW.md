# Internal Security Review — Hybrid PQC Platform

- **Scope:** commit `a6afb8f` and later work on `vibe/pqc-security-hardening-7192ff`
- **Reviewers:** internal (maintainer + agent-led code review)
- **Method:** manual code review of all security-relevant modules
  (`src/lib/*`, `src/app/api/**`, `src/proxy.ts`, `reference/`, `infra/`),
  guided by the threat model in `SECURITY_MODEL.md`, plus automated analysis
  (CodeQL `security-extended`, Trivy, gitleaks, npm/pip audit).
- **Status legend:** FIXED (in this PR) · OPEN · ACCEPTED RISK (documented)

> **This is an internal review. It does not replace an independent external
> cryptographic audit.** Do not present this platform to paying customers as
> "audited" until a third party has reviewed it — see §4.

## 1. Findings — Fixed

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| F-01 | High | Demo API key hardcoded in source, CI release notes, dashboard UI, and docs; shipped in every release artifact | `tenancy`, `client-api`, workflows, docs | Demo tenant now requires explicit `PQC_DEMO_API_KEY`; zero occurrences remain in source/CI (verified by grep) |
| F-02 | High | API keys stored as **unsalted SHA-256**; an empty-pepper HMAC was also possible (equivalent to unsalted SHA-256) | `tenancy/index.ts`, `reference/api-gateway/main.py` | HMAC-SHA256 with a **required** production pepper (`PQC_API_KEY_PEPPER`, fail-closed) and random per-process dev pepper; pre-1.0 breaking change documented in ADR-003 |
| F-03 | High | Hybrid KEM/sig deserialization accepted malformed inputs silently (short buffers → corrupt keys; unsigned-length signature parsing) | `hybrid-kem.ts`, `hybrid-sig.ts` | Exact-length enforcement for all key material; bounded, validated composite-signature parsing; unit tests added |
| F-04 | Medium | Audit log was a plain table — history could be rewritten undetectably | `audit/index.ts`, `db.ts` | SHA-256 hash chain (`prev_hash`→`event_hash`) + `auditVerifyChain()` (ADR-004) |
| F-05 | Medium | Tenant provisioning endpoint compared the provisioning secret with `!==` (timing side channel) | `src/app/api/v1/tenants/route.ts` | Length-guarded `timingSafeEqual` comparison |
| F-06 | Medium | HSTS header sent over plaintext HTTP (invalid per RFC 6797; fails compliance scanners) | `infra/reverse-proxy/nginx.conf` | Removed from the port-80 listener; TLS-only when a 443 block is added |
| F-07 | Medium | No SAST, secret scanning, container scanning, or SBOM in CI | `.github/workflows/` | New `security.yml`: CodeQL (TS+Py, security-extended), gitleaks, Trivy (vuln/misconfig/secret + image), CycloneDX SBOM (npm + PyPI) |
| F-08 | Low | Producers could not verify which parts of the docs matched reality | docs | ADRs 001–004, corrected ARCHITECTURE.md, OPERATIONS.md runbook |

## 2. Findings — Accepted Risks (explicit, with mitigations)

| ID | Severity | Risk | Mitigation / Condition |
|---|---|---|---|
| R-01 | Medium | KEK provided via env var (`PQC_MASTER_KEK_HEX`) instead of an HSM/KMS | Fail-closed in production; mandatory dual backup (`OPERATIONS.md §2`); external-KMS integration is the next milestone (ADR-003 roadmap) |
| R-02 | Medium | Audit hash chain assumes a single serialized writer; concurrent writes can fork the chain | Acceptable at current scale; at scale: queue to a single writer or Merkle-tree with external anchoring (ADR-004) |
| R-03 | Medium | No TLS termination in the bundled compose/nginx setup | Local/demo only; production must terminate TLS at the edge (Vercel/managed LB) or add a `listen 443 ssl` block with PQC-capable certs |
| R-04 | Low | `reference/` Python gateway shares crypto designs but is not a deployment target | Clearly labeled (ADR-001); CI keeps it as a cross-implementation oracle; Docker image exists for benchmarking only |
| R-05 | Low | Rate limiting uses a Postgres upsert counter | Multi-instance safe; Redis option if write load grows |
| R-06 | Low | `getSourceIp` trusts `X-Forwarded-For` | Behind a trusted proxy this is correct; direct exposure would allow spoofing — deploy only behind the provided nginx or a trusted LB |

## 3. Invariants Verified (spot-checked during review)

- No cryptographic primitive is implemented in-house (`@noble/*`, `liboqs`, `cryptography` only).
- KEM combiner binds both shared secrets **and** both public keys into HKDF (`draft-ounsworth-cfrg-kem-combiners`).
- Envelope: AES-256-GCM, per-seal nonce, AAD = `tenant_id:key_id` (cryptographic tenant isolation at rest).
- Fail-closed production: missing `DATABASE_URL`, `PQC_MASTER_KEK_HEX`, or `PQC_API_KEY_PEPPER` aborts startup.
- Private keys are never returned by any API route; `kmsRedactedView` strips sealed material.
- All SQL is parameterized and tenant-scoped.
- The public test KEK (`aa0102…`) is refused in production (upstream fix, preserved).

## 4. External Audit Statement

**Yes — an external security review is genuinely required** before selling to
real customers. Justification:

1. The product's value proposition is cryptography; a subtle flaw in the
   combiner, envelope, or key lifecycle invalidates the entire offering.
2. Internal review shares blind spots with the implementation (same authors,
   same assumptions).
3. Enterprise/government buyers with HNDL mandates will demand an audit
   report as a procurement gate.

Recommended scope (ordered): (1) `src/lib/crypto/*` and the hybrid
constructions, (2) `src/lib/kms/*` + key lifecycle state machine, (3) auth/
tenancy/isolation, (4) infra. Typical cost for this codebase size:
USD 30k–80k from a specialized firm (Cure53, Trail of Bits, Radically Open
Security, 7ASecurity). Until then, the honest marketing claim is
**"externally unreviewed; internal review published"** — never "audited".
