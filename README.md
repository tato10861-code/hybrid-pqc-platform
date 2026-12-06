# Hybrid PQC Enterprise Platform

**Enterprise-grade post-quantum cryptography as a service.**  
Enterprise hybrid post-quantum platform: ML-KEM-768 (NIST FIPS 203) and ML-DSA-65 (NIST FIPS 204) layered over X25519 and Ed25519. Protect long-lived data from harvest-now-decrypt-later attacks today.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE.md)
[![NIST FIPS 203](https://img.shields.io/badge/NIST-FIPS%20203-green)](https://csrc.nist.gov/pubs/fips/203/final)
[![NIST FIPS 204](https://img.shields.io/badge/NIST-FIPS%20204-green)](https://csrc.nist.gov/pubs/fips/204/final)
[![Security Level](https://img.shields.io/badge/Security%20Level-3-orange)](docs/SECURITY_MODEL.md)

**Author & sole copyright holder:** [`tato10861-code`](https://github.com/tato10861-code) — the entire platform (source code, architecture, documentation, security design) is authored and maintained by the repository owner. Copyright (c) 2026 tato10861-code. See [`LICENSE`](LICENSE.md).

---

## Why This Platform

The **Harvest-Now-Decrypt-Later (HNDL)** threat is real: adversaries with access to network traffic may store encrypted sessions today and decrypt them once a cryptographically-relevant quantum computer is available. NIST standardized post-quantum algorithms in 2024; migration timelines for long-lived secrets are **now**.

This platform provides a production-ready hybrid cryptographic foundation that organizations can deploy, integrate, or license immediately.

---

## Quickstart

```bash
git clone https://github.com/tato10861-code/hybrid-pqc-platform.git
cd hybrid-pqc-platform
cp .env.example .env   # set PQC_MASTER_KEK_HEX (openssl rand -hex 32) and PQC_DEMO_API_KEY
docker-compose up --build
```

| Service | URL | Description |
|---------|-----|-------------|
| Web Dashboard | http://localhost:3000 | Admin dashboard — keys, audit log, telemetry |
| API Gateway | http://localhost:8000/docs | FastAPI Swagger UI |
| Reverse Proxy | http://localhost:8080 | nginx (PQC-tuned) |

**Demo tenant:** enabled only when `PQC_DEMO_API_KEY` is set in your environment (see `.env.example`). No demo credential is embedded in the source or in production builds.

---

## Architecture

```mermaid
flowchart LR
    subgraph CLIENTS["Client Systems"]
        M2M["Tenant Applications<br/>(x-api-key)"]
        PROV["Provisioning Automation<br/>(x-provisioning-secret)"]
    end

    subgraph PLATFORM["Hybrid PQC Platform — Next.js 16 (system of record, ADR-001)"]
        API["REST API /api/v1/*"]
        DASH["Dashboard UI"]
        subgraph CORE["src/lib server modules"]
            TEN["tenancy — identity · rate limiting"]
            KMS["kms — AES-256-GCM envelope"]
            CRY["crypto — hybrid KEM · signatures"]
            AUD["audit — hash-chained log"]
        end
    end

    PG[("PostgreSQL 16 — Neon or self-hosted")]
    KEK["PQC_MASTER_KEK_HEX — environment only"]

    M2M --> API
    PROV --> API
    DASH --> API
    API --> TEN & KMS & CRY & AUD
    TEN & KMS & AUD --> PG
    KMS -.-> KEK
```

**Full architecture:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — system context, containers, production deployment topology, key state machine, envelope-encryption data flow, trust boundaries, and the KEK/DR model. Architecture decisions: [`docs/adr/`](docs/adr/) — ADR-001 defines the TypeScript stack (`src/`) as the system of record and the FastAPI/liboqs stack (`reference/`) as a non-deployment reference implementation for interop evaluation.

---

## Cryptographic Design

### Key Encapsulation: X25519 + ML-KEM-768

```
Shared Secret = HKDF-SHA256(
  ss_x25519 || ss_mlkem768 || ephem_pub_x25519 || pqc_kem_pub,
  info = "hybrid-kem-v1"
)
```

Follows IETF `draft-ounsworth-cfrg-kem-combiners`. Security holds if **either** algorithm remains unbroken.

### Digital Signatures: Ed25519 + ML-DSA-65

Both signatures are computed independently. Verification requires **both** to pass. A failure in either component invalidates the composite signature.

### Key Size Awareness

PQC keys and signatures are significantly larger than classical equivalents:

| Artifact | Classical | PQC (ML-KEM-768 / ML-DSA-65) |
|----------|-----------|-------------------------------|
| Public key | 32 bytes (X25519/Ed25519) | 1,184 / 1,952 bytes |
| Ciphertext / Signature | 32 / 64 bytes | 1,088 / up to 3,309 bytes |

nginx buffer limits, payload caps, and documentation are configured accordingly.

---

## Repository Layout

```
hybrid-pqc-platform/
├── src/                    # SYSTEM OF RECORD (ADR-001): Next.js 16 dashboard + API
├── reference/              # Reference stack (ADR-001) — not a deployment target
│   ├── api-gateway/        #   FastAPI in-memory gateway
│   ├── packages/           #   liboqs reference engine (crypto_core, kms_adapter)
│   └── web-dashboard/      #   reserved manifest stub
├── infra/
│   ├── docker/             # Multi-stage Dockerfiles (liboqs from source)
│   └── reverse-proxy/      # nginx config (PQC-tuned)
├── tests/
│   ├── unit/               # pytest unit tests (30+ cases)
│   ├── integration/        # Tenant isolation + lifecycle tests
│   └── benchmarks/         # Latency / payload overhead reports
├── docs/
│   ├── ARCHITECTURE.md     # system views, key lifecycle, KEK/DR model
│   ├── SECURITY_MODEL.md   # Threat model, invariants, SBOM
│   ├── API_SPEC.md         # Full REST API reference
│   ├── OPERATIONS.md       # SLOs, KEK backup/rotation runbook, IR
│   ├── adr/                # Architecture Decision Records (ADR-001..004)
│   ├── SECURITY_REVIEW.md  # Internal security review (findings + status)
│   └── HANDOVER_GUIDE.md   # Commercial readiness checklist
├── src/                    # SYSTEM OF RECORD (ADR-001): Next.js 16 dashboard + API
│   ├── app/api/v1/         #   REST route handlers
│   └── lib/                #   tenancy, kms (envelope), crypto, audit (hash chain)
├── docker-compose.yml
├── LICENSE.md              # MIT (no GPL/AGPL dependencies)
└── README.md
```

---

## Localization

The web platform is available in English (default, unprefixed URLs such as `/dashboard/keys`) and Arabic (`/ar/...`, right-to-left). Switching language is optional and available from every page.

- Dictionaries: `src/i18n/en.ts` is the source of truth; `src/i18n/ar.ts` must implement the same shape (TypeScript enforces this).
- Routes: pages live under `src/app/[lang]/`; `src/proxy.ts` serves English at unprefixed URLs.
- Adding a language: add its code to `src/i18n/config.ts`, create a dictionary file, and add a caption file under `public/video/` if the overview video needs subtitles.
- API responses and developer code samples remain in English by design.

## Running Tests

Web platform (Next.js, TypeScript):

```bash
npm ci
npm run test:unit                                  # crypto envelope and hybrid signatures

# Store integration tests run against a real PostgreSQL 16 database.
# Each run uses a disposable schema that is dropped afterwards.
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm run test:integration
```

Python gateway (legacy reference implementation):

```bash
pip install -r reference/api-gateway/requirements.txt

# Unit tests (require liboqs 0.16.0 and liboqs-python 0.16.0.2)
pytest tests/unit/ -v

# Integration tests
pytest tests/integration/ -v

# Benchmark suite
python tests/benchmarks/benchmark_pqc.py
python tests/benchmarks/benchmark_handshake.py
```

---

## Security Properties

| Property | Implementation |
|----------|---------------|
| No algorithm implemented from scratch | `@noble/*` (TS), `liboqs-python` + `cryptography` (Python) |
| Encryption != Authorization | Separate layers, no shared state |
| Private keys never in API responses | `kmsRedactedView()` strips all private fields |
| Private keys encrypted at rest | AES-256-GCM sealed under `PQC_MASTER_KEK_HEX`; fails closed in production if unset |
| API keys hashed, never stored raw | HMAC-SHA256 with optional server-side pepper (`PQC_API_KEY_PEPPER`) |
| Per-tenant rate limit, shared across instances (Postgres counter) | enforced in `tenancy` |
| CORS restricted to configured origins | `PQC_CORS_ORIGINS` (default `http://localhost:3000`) |
| No demo credentials in source | Demo tenant requires explicit `PQC_DEMO_API_KEY` configuration |
| Tamper-evident audit log | Append-only with SHA-256 hash chain (`prev_hash` → `event_hash`) |
| PQC size constraints respected | nginx buffers, payload limits all configured |

**Full security model:** [`docs/SECURITY_MODEL.md`](docs/SECURITY_MODEL.md)

---

## Commercial Use

This platform is available under two licensing models:

- **Full IP Transfer** — complete source code, documentation, and IP ownership transfer.
- **Non-Exclusive Source License** — perpetual, sublicensable license to use, modify, and deploy.

All dependencies are MIT, Apache-2.0, or BSD licensed. No GPL or AGPL components.

**Handover guide:** [`docs/HANDOVER_GUIDE.md`](docs/HANDOVER_GUIDE.md)

---

## Multilingual Support

- **Primary language:** English (all code, comments, documentation, API)
- **Dashboard UI:** Internationalization-ready (Next.js i18n)
- **API responses:** UTF-8 / JSON — locale-agnostic
- **Audit log:** ISO 8601 timestamps, UTC

---

## References

- [NIST FIPS 203 — ML-KEM](https://csrc.nist.gov/pubs/fips/203/final)
- [NIST FIPS 204 — ML-DSA](https://csrc.nist.gov/pubs/fips/204/final)
- [IETF draft-ounsworth-cfrg-kem-combiners](https://datatracker.ietf.org/doc/draft-ounsworth-cfrg-kem-combiners/)
- [Open Quantum Safe — liboqs](https://openquantumsafe.org/)
- [noble-post-quantum](https://github.com/paulmillr/noble-post-quantum)
