# Architecture — Hybrid PQC Enterprise Platform

## Overview

The platform provides **enterprise-grade post-quantum cryptography as a service**, combining NIST FIPS 203 (ML-KEM-768) and NIST FIPS 204 (ML-DSA-65) with classical X25519 and Ed25519 in a hybrid construction.

The hybrid approach is mandated by the **Harvest-Now-Decrypt-Later (HNDL)** threat: adversaries may record encrypted traffic today and decrypt it once a cryptographically-relevant quantum computer exists. The classical layer ensures compatibility and security against today's threats; the PQC layer ensures security against future quantum attacks. Breaking the combined construction requires breaking both simultaneously.

---

## Monorepo Layout

```
hybrid-pqc-platform/
├── apps/
│   ├── web-dashboard/      Next.js 16 dashboard — key management, audit log, telemetry
│   └── api-gateway/        FastAPI REST gateway — policy, KMS, audit, crypto endpoints
├── packages/
│   └── crypto_core/        Python hybrid crypto engine (zero network I/O)
├── infra/
│   ├── docker/             Dockerfiles (multi-stage, non-root, liboqs from source)
│   └── reverse-proxy/      nginx config (PQC-tuned buffer limits)
├── tests/
│   ├── unit/               Fast pytest suite (no network)
│   ├── integration/        Full HTTP via TestClient
│   └── benchmarks/         Latency / payload overhead reports
└── docs/                   Architecture, security model, API spec, handover guide
```

---

## Component Architecture

```
┌─────────────────────────────────────────────────┐
│                  Client / Browser                │
└───────────────────────┬─────────────────────────┘
                        │ HTTPS
                        ▼
┌─────────────────────────────────────────────────┐
│          nginx reverse-proxy (:8080)             │
│  (PQC-tuned headers: 32k buffers, 25 MB body)   │
└────────────┬────────────────┬───────────────────┘
             │                │
             ▼                ▼
┌────────────────┐   ┌───────────────────────────┐
│  Next.js 16    │   │   FastAPI API Gateway       │
│  Dashboard     │   │   (:8000)                  │
│  (:3000)       │   │                            │
│                │   │  /api/v1/tenants            │
│  Key Mgmt      │   │  /api/v1/keys              │
│  Crypto Lab    │   │  /api/v1/keys/rotate        │
│  Audit Log     │   │  /api/v1/keys/{id}/revoke   │
│  Telemetry     │   │  /api/v1/policies          │
│  Policies      │   │  /api/v1/crypto/sign        │
│                │   │  /api/v1/crypto/verify      │
│  TypeScript    │   │  /api/v1/audit-logs         │
│  @noble/pqc    │   │                            │
└────────────────┘   └────────────┬──────────────┘
                                  │
                                  ▼
                     ┌────────────────────────────┐
                     │   packages/crypto_core      │
                     │                            │
                     │   HybridCryptoEngine        │
                     │   - generate_hybrid_identity│
                     │   - encapsulate / decapsulate│
                     │   - sign / verify           │
                     │   - encrypt_envelope (AES)  │
                     │                            │
                     │   Libraries:               │
                     │   - liboqs-python (ML-KEM, │
                     │     ML-DSA)                │
                     │   - cryptography (X25519,  │
                     │     Ed25519, HKDF, AES-GCM)│
                     └────────────────────────────┘
```

---

## Cryptographic Design

### Key Encapsulation (KEM)

**Algorithm suite:** `X25519 + ML-KEM-768`  
**Standard:** NIST FIPS 203 (ML-KEM-768) + RFC 7748 (X25519)

```
Alice (encapsulator):
  ephem_priv, ephem_pub  ← X25519.GenerateKeyPair()
  ss_x25519             ← X25519.DH(ephem_priv, recipient_pub)
  pqc_ct, ss_mlkem      ← ML-KEM-768.Encapsulate(recipient_pqc_pub)
  ss                    ← HKDF-SHA256(ss_x25519 ∥ ss_mlkem ∥ ephem_pub ∥ recipient_pqc_pub,
                                      info="hybrid-kem-v1")
  → send (ephem_pub, pqc_ct)

Bob (decapsulator):
  ss_x25519             ← X25519.DH(priv_x25519, ephem_pub)
  ss_mlkem              ← ML-KEM-768.Decapsulate(priv_pqc_kem, pqc_ct)
  ss                    ← HKDF-SHA256(same inputs)
```

The KEM combiner follows IETF `draft-ounsworth-cfrg-kem-combiners`.

### Digital Signatures

**Algorithm suite:** `Ed25519 + ML-DSA-65`  
**Standard:** NIST FIPS 204 (ML-DSA-65) + RFC 8032 (Ed25519)

Both signatures are computed independently over the same message. Verification requires **both** to pass. A failure of either component invalidates the composite signature.

### Envelope Encryption

Data at rest is protected with **AES-256-GCM**. The 32-byte session key comes from the hybrid KEM shared secret. Private keys are wrapped in an envelope before storage (never stored in plaintext).

---

## Multi-Tenant Isolation

- Each API key resolves to exactly one `tenant_id`.
- API key hashes (SHA-256) are stored; raw keys are never persisted or logged.
- Key records, audit events, and policies are scoped to `tenant_id`.
- Cross-tenant data access is impossible by design: all queries include `tenant_id` as a primary filter.

---

## Key State Machine

```
         ┌─────────┐
         │  active │ ← only state that encrypts/signs new data
         └────┬────┘
              │ rotate()
              ▼
      ┌──────────────┐
      │ verify_only  │ ← still valid for verification/decapsulation
      └──────┬───────┘
             │ retire() / revoke()
             ▼
       ┌──────────┐
       │ revoked  │ ← cannot be used for any operation
       └──────────┘
```

Zero-downtime rotation: the previous `active` key moves to `verify_only` while the new `active` key takes over. In-flight decapsulations and verifications continue against the old key during the transition window.

---

## Production Hardening Checklist

- [ ] Replace in-memory stores with PostgreSQL + a dedicated KMS (e.g. AWS KMS, HashiCorp Vault, or Neon)
- [ ] Add TLS termination at the nginx layer with PQC-hybrid TLS certs (NIST FIPS 140-3)
- [ ] Configure horizontal pod autoscaling for the API Gateway
- [ ] Enable structured logging and ship to a SIEM
- [ ] Set up Prometheus metrics + Grafana dashboards for key operation latencies
- [ ] Implement per-tenant rate limiting (see `tenancy/` module)
- [ ] Configure automated key rotation via a scheduler (e.g. Kubernetes CronJob)

## Operational Reference Architecture

The repository currently supports two runtime profiles. The **evaluation profile** runs the Next.js dashboard and its authenticated route handlers for the interactive demo, while the FastAPI service remains the isolated liboqs-backed gateway used by Docker and integration tests. The **production profile** should place a managed edge/WAF in front of the reverse proxy, route all mutating API traffic to the FastAPI gateway, and keep the dashboard stateless.

```mermaid
flowchart LR
  U[Operator / Service Client] --> WAF[WAF + Rate Limit]
  WAF --> RP[Reverse Proxy]
  RP --> WEB[Next.js Dashboard]
  RP --> API[FastAPI Gateway]
  API --> AUTH[OIDC / Tenant Auth]
  API --> DB[(PostgreSQL: metadata + audit)]
  API --> KMS[Cloud KMS / HSM]
  API --> OQS[Crypto Worker: liboqs]
  API --> OBS[Logs + Metrics + SIEM]
```

Trust boundaries are explicit: browsers may receive redacted public metadata only; private key material is unwrapped inside the gateway/KMS boundary; audit records are append-only and must be written to durable storage before a successful mutation is returned. PostgreSQL should enforce tenant scoping with row-level security, and the KMS/HSM should own the wrapping key so application restarts cannot silently regenerate production encryption state.

The current in-memory KMS and audit stores are deliberately evaluation-only. They reset on process restart and must not be presented as highly available production services. Before a public enterprise launch, complete the checklist above, add OIDC with short-lived scoped tokens, remove the browser demo credential, publish cross-language test vectors for the hybrid combiner, and obtain an independent cryptographic review. The platform is therefore **interactive and demonstrable today**, but it is not yet a FIPS-validated or production HSM-backed cryptographic module.
