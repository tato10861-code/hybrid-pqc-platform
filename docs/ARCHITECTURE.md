# Architecture — Hybrid PQC Enterprise Platform

## Overview

The platform provides **post-quantum cryptography as a service**, combining
NIST FIPS 203 (ML-KEM-768) and NIST FIPS 204 (ML-DSA-65) with classical
X25519 and Ed25519 in a hybrid construction. It protects long-lived secrets
against Harvest-Now-Decrypt-Later (HNDL) attacks: breaking the combined
construction requires breaking **both** algorithm layers simultaneously.

**System of record:** the TypeScript stack (Next.js 16 + `src/lib`).
The Python/FastAPI stack is a reference/interop implementation — see
[ADR-001](adr/ADR-001-stack-unification.md).

Decision records: [ADR-001](adr/ADR-001-stack-unification.md) (stack roles),
[ADR-002](adr/ADR-002-hybrid-suites-and-combiner.md) (crypto suites),
[ADR-003](adr/ADR-003-identity-and-key-material.md) (key material & KEK),
[ADR-004](adr/ADR-004-audit-hash-chain.md) (audit chain).

---

## C4 Level 1 — System Context

```
                      ┌────────────────────────┐
                      │   Tenant Operator      │
                      │  (dashboard browser)   │
                      └───────────┬────────────┘
                                  │ HTTPS
                                  ▼
┌──────────────────────────────────────────────────────────────┐
│                Hybrid PQC Platform (this repo)               │
│  • multi-tenant key lifecycle (KEM + signature suites)       │
│  • hybrid crypto operations (encapsulate/sign/verify)        │
│  • policy, audit (hash-chained), rate limiting               │
└──────────────────────────────┬───────────────────────────────┘
                               │ SQL (parameterized, TLS)
                               ▼
                      ┌────────────────┐
                      │ PostgreSQL 16  │
                      │  (Neon or self)│
                      └────────────────┘
```

## C4 Level 2 — Containers

```
┌─────────────────────────────────────────────────────────────────────┐
│                        docker-compose network                        │
│                                                                      │
│  ┌──────────────────┐        ┌──────────────────────────────────┐   │
│  │ nginx :8080      │───────▶│ Next.js 16 (SYSTEM OF RECORD)    │   │
│  │ PQC-tuned        │        │ :3000                            │   │
│  │ buffers (16k/32k)│        │                                  │   │
│  │ 25 MB body cap   │        │  UI: (dashboard)/* pages         │   │
│  └──────────────────┘        │  API: /api/v1/* route handlers   │   │
│                              │        │                         │   │
│  ┌──────────────────┐        │        ▼                         │   │
│  │ FastAPI :8000    │        │  src/lib server modules:         │   │
│  │ REFERENCE ONLY   │        │   ├─ lib/tenancy   (identity)    │   │
│  │ (ADR-001)        │        │   ├─ lib/kms       (envelope)    │   │
│  │ liboqs engine    │        │   ├─ lib/crypto    (hybrid PQC)  │   │
│  │ in-memory stores │        │   ├─ lib/policy                 │   │
│  └──────────────────┘        │   └─ lib/audit     (hash chain)  │   │
│                              └────────────┬─────────────────────┘   │
│                                           │ SQL                      │
│                                           ▼                          │
│                              ┌──────────────────────────────────┐   │
│                              │ PostgreSQL: pqc_keys,            │   │
│                              │ pqc_tenants, pqc_audit_log,      │   │
│                              │ pqc_policies                     │   │
│                              └──────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

**Trust boundaries:** (1) browser ↔ nginx, (2) nginx ↔ containers,
(3) app ↔ database, (4) code ↔ `PQC_MASTER_KEK_HEX` (the KEK must never
enter the database or API responses).

## Monorepo Layout (actual)

```
hybrid-pqc-platform/
├── src/                       # SYSTEM OF RECORD (Next.js 16, ADR-001)
│   ├── app/(dashboard)/       #   UI: keys, crypto lab, audit, policies, telemetry
│   ├── app/api/v1/            #   REST API (tenants, keys, policies, crypto, audit)
│   └── lib/
│       ├── crypto/            #   hybrid-kem.ts, hybrid-sig.ts (@noble/*)
│       ├── kms/               #   envelope.ts (AES-256-GCM+AAD), key-store.ts
│       ├── tenancy/           #   API-key identity, rate limiting
│       ├── audit/             #   append-only log + SHA-256 chain
│       └── db.ts              #   Postgres/Neon handle + migrations
├── reference/                 # Reference stack (ADR-001) — not a deployment target
│   ├── api-gateway/           #   FastAPI in-memory gateway
│   ├── packages/              #   crypto_core + kms_adapter (liboqs)
│   └── web-dashboard/         #   reserved manifest stub
├── infra/
│   ├── docker/                # multi-stage Dockerfiles (liboqs pinned from source)
│   └── reverse-proxy/         # nginx (PQC-sized buffers, security headers)
├── tests/
│   ├── web/                   #   unit tests (node:test): crypto bounds, audit chain
│   ├── integration/           #   real-PostgreSQL store tests (disposable schema)
│   ├── unit/ + integration/   #   pytest suites (reference engine)
│   └── benchmarks/            #   latency / payload overhead
└── docs/                      # architecture (this file), security model,
                               # API spec, operations, ADRs, handover
```

---

## Cryptographic Design

### Key Encapsulation (KEM) — `X25519 + ML-KEM-768`

Per [ADR-002](adr/ADR-002-hybrid-suites-and-combiner.md) and
IETF `draft-ounsworth-cfrg-kem-combiners`:

```
Encapsulator                              Decapsulator (key holder)
────────────                              ─────────────────────────
ephem ← X25519.keygen()
ss_x ← X25519.DH(ephem, recip_pub)        ss_x ← X25519.DH(priv_x25519, ephem_pub)
(ct, ss_pq) ← ML-KEM768.Encap(pub)        ss_pq ← ML-KEM768.Decap(ct, priv_pqc)

ss = HKDF-SHA256(ss_x ‖ ss_pq,
                 info = ek_x25519 ‖ ek_mlkem ‖ "hybrid-kem-v1")
```

Both shared secrets **and both public keys** are bound into the KDF. Type
and length invariants are enforced at deserialization (exact byte lengths;
malformed input throws, never truncates).

### Composite Signatures — `Ed25519 + ML-DSA-65`

Both algorithms sign independently; verification requires **both** to pass
(AND-composition). Failure of either component invalidates the signature.

### Envelope Encryption at Rest

Private keys are sealed with AES-256-GCM (version byte, 96-bit nonce,
128-bit tag) with **AAD = `tenant_id:key_id`**, so a sealed blob transplanted
to another tenant or key id fails authentication. Full rationale and the KEK
lifecycle: [ADR-003](adr/ADR-003-identity-and-key-material.md).

---

## Key State Machine

```
        ┌──────────┐
        │  active  │ → only state that signs/encapsulates new data
        └────┬─────┘
             │ rotate()  — replacement created & activated FIRST,
             │             then the old key is demoted (no window
             │             where the tenant has no active key)
             ▼
   ┌───────────────┐
   │  verify_only  │ → still valid for verify/decapsulate (in-flight data)
   └───────┬───────┘
           │ retire() / revoke()
           ▼
     ┌──────────┐
     │ revoked  │ → cannot be used for ANY operation; kmsGetPrivateKey
     └──────────┘   returns null; revocation is terminal (idempotent)
```

Sequence — zero-downtime rotation:

```
Client            API (src/app/api/v1/keys)          KMS / DB
  │  POST /keys/rotate   │                              │
  │─────────────────────▶│  check policy + rate limit   │
  │                      │  generate new hybrid pair    │
  │                      │  seal priv (AAD tenant:key)  │
  │                      │  INSERT new key state=active │
  │                      │─────────────────────────────▶│
  │                      │  UPDATE old key state=verify_only
  │                      │─────────────────────────────▶│
  │  ◀─ new key_id ──────│  audit(key.rotate)           │
```

If any step fails, the tenant always retains an active key: the replacement
is committed before the old key is demoted.

---

## Multi-Tenant Isolation (defense in depth)

1. **Query level:** every read/write on `pqc_keys`, `pqc_policies`,
   `pqc_audit_log` filters on `tenant_id` derived from the API key.
2. **Cryptographic level:** sealed private keys are AAD-bound to
   `tenant:key` — cross-tenant blob transplantation fails GCM authentication
   even if the query filter were bypassed.
3. **Audit level:** events are tenant-scoped; verification re-computes the
   chain so retroactive edits are detectable.

---

## KEK Lifecycle and Disaster Recovery

Full runbook: [`docs/OPERATIONS.md`](OPERATIONS.md). Non-negotiables:

- `PQC_MASTER_KEK_HEX` is required in production (fail-closed) and must be
  backed up in at least two independent secure locations **before** the first
  key is provisioned — losing the KEK without backup makes every sealed key
  unrecoverable by design.
- KEK compromise is a full-security-event: rotate the KEK, re-seal all
  `encrypted_private_key` values (versioned envelopes support this), and
  audit the re-wrap.

---

## Production Hardening Checklist

Status mirrors reality; unchecked items are pending work, not aspirational
claims.

- [x] Persistent storage (PostgreSQL/Neon) with parameterized tenant-scoped SQL
- [x] Envelope encryption with AAD binding; fail-closed KEK in production
- [x] Tamper-evident audit hash chain (`auditVerifyChain`)
- [x] Strict deserialization length checks on all PQC key material
- [x] CI: SAST (CodeQL), secret scan (gitleaks), Trivy, SBOM (CycloneDX)
- [ ] External KMS/HSM root (AWS KMS / Vault Transit) per ADR-003 roadmap
- [ ] TLS termination at nginx with PQC-hybrid certificates
- [x] Shared per-tenant rate limiter (Postgres upsert counter, multi-instance safe)
- [ ] Audit hash chain: serialize writers or upgrade to a Merkle-tree design (ADR-004)
- [ ] Structured logging → SIEM; Prometheus metrics + Grafana dashboards
- [ ] Automated key-rotation scheduler (per-tenant `rotation_interval_days`)
- [ ] External cryptographic review / penetration test
