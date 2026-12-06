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
[ADR-004](adr/ADR-004-audit-hash-chain.md) (audit chain),
[ADR-005](adr/ADR-005-external-kms-migration.md) (external KMS/HSM migration).

---

## System Context (systems only)

No human actors are modeled: every interaction with the platform is
machine-to-machine over HTTPS, authenticated by a key material header
(`x-api-key` for tenants, `x-provisioning-secret` for provisioning).

```mermaid
flowchart LR
    subgraph EXT["External Systems"]
        CLIENT["Tenant Applications<br/>(machine clients)"]
        DASH["Dashboard SPA<br/>(browser session)"]
        PROV["Provisioning Clients<br/>(tenant onboarding automation)"]
        CI["CI/CD Pipeline<br/>(GitHub Actions)"]
    end

    subgraph PLATFORM["Hybrid PQC Platform"]
        API["REST API<br/>/api/v1/*"]
        UI["Dashboard UI"]
    end

    DB[("PostgreSQL 16<br/>(Neon or self-hosted)")]

    CLIENT -- "HTTPS · x-api-key" --> API
    DASH -- "HTTPS · x-api-key" --> UI
    UI -- "server-side proxy" --> API
    PROV -- "HTTPS · x-provisioning-secret" --> API
    API -- "TLS · parameterized SQL" --> DB
    CI -- "test · scan · deploy" --> PLATFORM
```

## Containers

```mermaid
flowchart TB
    subgraph EDGE["Trust boundary 1 — TLS termination"]
        NGINX["nginx reverse proxy<br/>PQC-sized buffers (16k/32k) · 25 MB body cap<br/>security headers"]
    end

    subgraph APP["Trust boundary 2 — application"]
        NEXT["Next.js 16 — SYSTEM OF RECORD (ADR-001)<br/>UI: (dashboard)/* pages<br/>API: /api/v1/* route handlers"]
        REF["FastAPI + liboqs — REFERENCE ONLY (ADR-001)<br/>in-memory stores · not a deployment target"]
    end

    subgraph LIB["src/lib server modules"]
        TEN["tenancy/<br/>API-key identity · rate limiting"]
        KMS["kms/<br/>envelope encryption (AES-256-GCM)"]
        CRY["crypto/<br/>hybrid-kem · hybrid-sig (@noble/*)"]
        POL["policy/"]
        AUD["audit/<br/>append-only log + SHA-256 chain"]
    end

    subgraph DATA["Trust boundary 3 — persistence"]
        PG[("PostgreSQL<br/>pqc_tenants · pqc_keys · pqc_audit_log · pqc_policies · pqc_rate_limits")]
    end

    subgraph KEK["Trust boundary 4 — root key material"]
        ENV["PQC_MASTER_KEK_HEX<br/>(environment only — never in DB or API responses)"]
    end

    NGINX --> NEXT
    NEXT --> TEN & KMS & CRY & POL & AUD
    REF -. "interop reference" .-> CRY
    TEN & AUD --> PG
    KMS --> PG
    KMS -. "seal/unseal" .-> ENV
```

## Production Deployment Topology

```mermaid
flowchart LR
    subgraph GH["GitHub"]
        REPO["main / PR branches"] --> ACT["GitHub Actions<br/>build · typecheck · lint · unit + integration tests<br/>CodeQL · gitleaks · Trivy · CycloneDX SBOM"]
    end

    subgraph VER["Vercel"]
        PROD["Production deployment<br/>(main)"]
        PREV["Preview deployments<br/>(PR branches)"]
        FN["Next.js serverless functions<br/>/api/v1/* handlers"]
    end

    subgraph NEON["Neon"]
        PGP[("Serverless PostgreSQL 16<br/>branch: production")]
    end

    ACT -- "deploy on green CI" --> PROD
    ACT -- "preview on PR" --> PREV
    PROD --> FN
    PREV --> FN
    FN -- "TLS · pooled connection" --> PGP
```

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

```mermaid
stateDiagram-v2
    [*] --> active : create()
    active --> active : encapsulate / sign
    active --> verify_only : rotate() - replacement activated first
    verify_only --> verify_only : verify / decapsulate
    verify_only --> revoked : retire() / revoke()
    active --> revoked : revoke()
    revoked --> [*] : terminal and idempotent
```

Sequence — zero-downtime rotation:

```mermaid
sequenceDiagram
    autonumber
    participant C as Tenant Client
    participant API as POST /api/v1/keys/rotate
    participant KMS as KMS (key-store)
    participant DB as PostgreSQL
    participant AU as Audit Log

    C->>API: x-api-key · key_id
    API->>API: authenticate · rate limit · policy check
    API->>KMS: generate new hybrid pair
    KMS->>KMS: seal private key (AES-256-GCM, AAD = tenant:key)
    KMS->>DB: INSERT new key (state = active)
    KMS->>DB: UPDATE old key (state = verify_only)
    API->>AU: append key.rotate event (hash-chained)
    API-->>C: 201 · new key_id
```

If any step fails, the tenant always retains an active key: the replacement
is committed before the old key is demoted.

## Envelope Encryption Data Flow

```mermaid
flowchart TB
    GEN["generate hybrid key pair<br/>(X25519+ML-KEM-768 or Ed25519+ML-DSA-65)"]
    PUB["public key<br/>stored plaintext (redacted views only)"]
    PRIV["private key"]
    AAD["AAD = tenant_id:key_id"]
    KEK["PQC_MASTER_KEK_HEX<br/>(environment, never persisted)"]
    GCM["AES-256-GCM<br/>version byte 0x01 · 96-bit nonce · 128-bit tag"]
    SEALED["sealed blob<br/>encrypted_private_key column"]
    USE["crypto operations<br/>(decapsulate / sign)"]

    GEN --> PUB & PRIV
    PRIV --> GCM
    KEK --> GCM
    AAD --> GCM
    GCM --> SEALED
    SEALED -->|"unseal only inside the process,<br/>AAD re-verified"| USE
```

A sealed blob transplanted to another tenant or key id fails GCM
authentication: the AAD binds every ciphertext to its tenant and key.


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
- [ ] External KMS/HSM root (AWS KMS / Vault Transit) — migration plan: [ADR-005](adr/ADR-005-external-kms-migration.md)
- [ ] TLS termination at nginx with PQC-hybrid certificates
- [x] Shared per-tenant rate limiter (Postgres upsert counter, multi-instance safe)
- [ ] Audit hash chain: serialize writers or upgrade to a Merkle-tree design (ADR-004)
- [ ] Structured logging → SIEM; Prometheus metrics + Grafana dashboards
- [x] Rotation intelligence: policy-driven default TTL, `GET /api/v1/keys/rotation-due`, exportable audit chain (`GET /api/v1/audit-log/export`)
- [ ] Scheduled rotation executor (cron/queue consuming `rotation-due`)
- [ ] External cryptographic review / penetration test
